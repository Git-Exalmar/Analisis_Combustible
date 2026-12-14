"""Servicio de scoring para Azure App Service (contenedor de Dockerfile.scoring).

Cada INTERVALO_MIN minutos ejecuta `python -m scripts.scoring --destino sql` en un proceso aparte
(si una corrida falla o se cuelga, no tumba al servicio) y responde por HTTP en PORT:

    GET /        -> 200 siempre (App Service solo necesita saber que el contenedor está vivo)
    GET /salud   -> 200 si la última corrida salió bien; 503 tras 3 errores seguidos (chequeo de salud)

Uso local:  py -m scripts.servicio_scoring   (necesita el .env con DB_USER_QAS / DB_PASS_QAS)
"""
import datetime as dt
import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

INTERVALO_SEG = float(os.getenv("INTERVALO_MIN", "5")) * 60
LIMITE_SEG = float(os.getenv("LIMITE_CORRIDA_MIN", "4")) * 60   # una corrida normal tarda < 1 min
PUERTO = int(os.getenv("PORT", "8000"))
MAX_ERRORES = 3

estado = {
    "servicio_desde_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    "intervalo_min": INTERVALO_SEG / 60,
    "corridas": 0,
    "errores_seguidos": 0,
    "ultima": None,
}


def log(msg):
    print(f"[{dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M:%S}Z] {msg}", flush=True)


def correr():
    t0 = time.monotonic()
    try:
        r = subprocess.run([sys.executable, "-m", "scripts.scoring", "--destino", "sql"],
                           capture_output=True, text=True, timeout=LIMITE_SEG)
        ok = r.returncode == 0
        # En el log solo lo útil: las líneas de resumen si salió bien; el error si falló
        lineas = (r.stdout if ok else (r.stderr or r.stdout)).strip().splitlines()
        detalle = "\n".join(l for l in lineas if l.startswith(("[", "Leídos", "Escritos", "Sin telemetría", "Poniéndose al día"))) if ok else "\n".join(lineas[-15:])
    except subprocess.TimeoutExpired:
        ok, detalle = False, f"La corrida pasó de {LIMITE_SEG / 60:g} min y se canceló"
    seg = time.monotonic() - t0
    estado["corridas"] += 1
    estado["errores_seguidos"] = 0 if ok else estado["errores_seguidos"] + 1
    estado["ultima"] = {"fin_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                        "ok": ok, "segundos": round(seg, 1), "detalle": detalle[-1500:]}
    log(f"{'OK' if ok else 'ERROR'} en {seg:.0f} s\n{detalle}")


def bucle():
    while True:
        t0 = time.monotonic()
        try:
            correr()
        except Exception as e:  # nunca dejar morir el bucle
            log(f"ERROR inesperado del servicio: {e}")
        time.sleep(max(10, INTERVALO_SEG - (time.monotonic() - t0)))


class Salud(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.rstrip("/") == "/salud":
            codigo = 503 if estado["errores_seguidos"] >= MAX_ERRORES else 200
        else:
            codigo = 200
        cuerpo = json.dumps(estado, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def log_message(self, *args):  # sin una línea de log por cada chequeo de salud
        pass


if __name__ == "__main__":
    log(f"Servicio de scoring: cada {INTERVALO_SEG / 60:g} min · salud en el puerto {PUERTO}")
    threading.Thread(target=bucle, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", PUERTO), Salud).serve_forever()
