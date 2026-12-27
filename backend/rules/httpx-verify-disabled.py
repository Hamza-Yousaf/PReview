import httpx

# ruleid: httpx-verify-disabled
httpx.get("https://example.com", verify=False)

# ruleid: httpx-verify-disabled
client = httpx.Client(timeout=5, verify=False)

# ok: httpx-verify-disabled
httpx.get("https://example.com")

# ok: httpx-verify-disabled
httpx.get("https://example.com", verify=True)
