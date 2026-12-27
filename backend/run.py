import shutil

from app import create_app

app = create_app()

if __name__ == "__main__":
    scanners = ("semgrep", "bandit", "gitleaks", "osv-scanner")
    status = "; ".join(
        f"{name}: found: {path}" if (path := shutil.which(name)) else f"{name}: missing"
        for name in scanners
    )
    print(f"Optional scanners: {status}", flush=True)
    app.run(host="127.0.0.1", port=5000, debug=True)
