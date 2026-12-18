import os, json, urllib.request, sys
def _dev_secret(name="CLERK_SECRET_KEY"):
    if os.environ.get(name): return os.environ[name]
    for line in open("/app/backend/.env"):
        if line.startswith(name + "="): return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit("no key")
SK = _dev_secret()
def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method,
        headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))
email = sys.argv[1] if len(sys.argv) > 1 else "owner+clerk_test@example.com"
found = bapi(f"/users?email_address={urllib.parse.quote(email)}", method="GET") if False else None
try:
    user = bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True})
except urllib.error.HTTPError:
    q = urllib.request.Request("https://api.clerk.com/v1/users?email_address=" + urllib.parse.quote(email),
        headers={"Authorization": "Bearer " + SK, "User-Agent": "emergent-test"})
    user = json.load(urllib.request.urlopen(q))[0]
session = bapi("/sessions", {"user_id": user["id"]})
token = bapi(f"/sessions/{session['id']}/tokens", {"expires_in_seconds": 1200})["jwt"]
ticket = bapi("/sign_in_tokens", {"user_id": user["id"], "expires_in_seconds": 1200})["token"]
print(json.dumps({"token": token, "ticket": ticket, "user_id": user["id"]}))
