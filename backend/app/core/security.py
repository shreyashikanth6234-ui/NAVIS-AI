import base64, hashlib, hmac, json, time
from .config import settings

def hash_password(password: str) -> str:
    salt = base64.urlsafe_b64encode(hashlib.sha256(str(time.time_ns()).encode()).digest()[:16]).decode()
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 180_000).hex()
    return f"pbkdf2_sha256${salt}${digest}"

def verify_password(password: str, encoded: str) -> bool:
    try:
        _, salt, expected = encoded.split("$", 2)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 180_000).hex()
        return hmac.compare_digest(actual, expected)
    except (ValueError, AttributeError):
        return False

def create_token(user_id: int, role: str) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"sub": user_id, "role": role, "exp": int(time.time()) + 86400}).encode()).decode().rstrip("=")
    sig = hmac.new(settings.secret_key.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return payload + "." + sig

def decode_token(token: str):
    try:
        payload, signature = token.split(".", 1)
        expected = hmac.new(settings.secret_key.encode(), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected): return None
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if data.get("exp", 0) < int(time.time()): return None
        return data
    except Exception:
        return None
