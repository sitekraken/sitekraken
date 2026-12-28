import hashlib
import os

from fastapi import Request, Response

from .store import state


def source(request: Request):
    # Only the internal gateway publishes a port. It overwrites this header.
    address = request.headers.get("x-real-ip") or (
        request.client.host if request.client else ""
    )
    return hashlib.blake2s(
        address.encode(), key=os.environ["KV_PASSWORD"].encode()[:32], digest_size=12
    ).hexdigest()


WINDOW = """
local now=redis.call('TIME')
local t=now[1]*1000000+now[2]
local width=tonumber(ARGV[2])*1000000
redis.call('ZREMRANGEBYSCORE',KEYS[1],0,t-width)
if redis.call('ZCARD',KEYS[1])+tonumber(ARGV[3])>tonumber(ARGV[1]) then
 local first=redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES')
 return math.ceil((tonumber(first[2])+width-t)/1000000)
end
for i=1,tonumber(ARGV[3]) do
 redis.call('ZADD',KEYS[1],t,now[1]..':'..now[2]..':'..i)
end
redis.call('EXPIRE',KEYS[1],ARGV[2])
return 0
"""


async def throttle(key, maximum, seconds=60, cost=1):
    wait = await state.eval(WINDOW, 1, "limit:" + ":".join(key), maximum, seconds, cost)
    if wait:
        return Response(status_code=429, headers={"Retry-After": str(wait)})
    return None
