# Use an owned PTY only to transfer JSON without echoing credentials.
import sys, termios, json, subprocess, os
settings = termios.tcgetattr(sys.stdin.fileno())
hidden = list(settings)
hidden[3] &= ~termios.ECHO
termios.tcsetattr(sys.stdin.fileno(), termios.TCSANOW, hidden)
print("Ready for private JSON (input is hidden).", flush=True)
try:
    data = sys.stdin.readline()
finally:
    termios.tcsetattr(sys.stdin.fileno(), termios.TCSANOW, settings)
values = json.loads(data)
if values.get("operation") == "preview":
    environment = os.environ.copy()
    environment.update(values["variables"])
    child = subprocess.Popen(["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3003"], env=environment)
    try:
        sys.exit(child.wait())
    except KeyboardInterrupt:
        child.terminate()
        child.wait()
elif values.get("operation") == "check-access":
    child = subprocess.run(["node", "scripts/check-supabase-access.mjs"], input=json.dumps(values["variables"]), text=True)
    sys.exit(child.returncode)
else:
    child = subprocess.run(["node", "scripts/configure-supabase.mjs"], input=json.dumps(values["variables"]), text=True)
    sys.exit(child.returncode)
