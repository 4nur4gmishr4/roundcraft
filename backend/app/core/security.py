from collections import OrderedDict, deque
from threading import Lock
from time import monotonic
from fastapi import HTTPException, Request
import re


class RateLimiter:
    """Bounded process-local limiter. Persistent AI quota is enforced separately."""
    def __init__(self, max_keys=4096):
        self.max_keys = max_keys
        self.buckets = OrderedDict()
        self.lock = Lock()

    def check(self, key, limit, window):
        now = monotonic()
        cutoff = now - window
        with self.lock:
            for old_key in list(self.buckets):
                old = self.buckets[old_key]
                if not old or old[-1] <= now - 3600:
                    self.buckets.pop(old_key, None)
            if key not in self.buckets:
                if len(self.buckets) >= self.max_keys:
                    raise HTTPException(429, "Too many requests. Try again later.", headers={"Retry-After": "60"})
                self.buckets[key] = deque()
            bucket = self.buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                raise HTTPException(429, "Too many requests. Try again later.", headers={"Retry-After": str(window)})
            bucket.append(now)
            self.buckets.move_to_end(key)


auth_limiter = RateLimiter()
request_limiter = RateLimiter()


def client_key(request: Request):
    # Do not trust caller-supplied X-Forwarded-For headers.
    return request.client.host if request.client else "unknown"


def redact_text(value: str) -> str:
    """Best-effort contact redaction, not a claim of full anonymization."""
    value = re.sub(r"(?i)\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b", "[email removed]", value)
    value = re.sub(r"(?<!\w)\+?\d[\d ().-]{7,}\d(?!\w)", "[phone removed]", value)
    return value


def redact_identity(value: str, user) -> str:
    """Remove known account identity before provider processing; not full anonymization."""
    value = redact_text(value)
    name = " ".join(f"{user.first_name} {user.last_name}".split())
    if len(name) >= 3:
        pattern = r"(?<!\w)" + r"\s+".join(re.escape(part) for part in name.split()) + r"(?!\w)"
        value = re.sub(pattern, "[name removed]", value, flags=re.I)
    return value


def require_consent(value: bool):
    if value is not True:
        raise HTTPException(400, "Consent is required before sending data to AI providers.")
