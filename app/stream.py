"""One stream entry per event. Keep the exact range until ClickHouse confirms it."""

import json
import os
import secrets

from .store import queue

CAPACITY = int(os.getenv("QUEUE_CAPACITY", "200000"))
BATCH_SIZE = min(10000, max(1, int(os.getenv("BATCH_SIZE", "10000"))))
INTERVAL = float(os.getenv("FLUSH_SECONDS", "1"))

ENQUEUE = """
if redis.call('XLEN','events')+#ARGV>tonumber(KEYS[1]) then return 0 end
for i,value in ipairs(ARGV) do redis.call('XADD','events','*','data',value) end
return 1
"""


async def enqueue(rows):
    return await queue.eval(
        ENQUEUE, 1, CAPACITY, *(json.dumps(row, separators=(",", ":")) for row in rows)
    )


# Atomically lease disjoint ranges. Reuse the original batch ID after a crash.
CLAIM = """
local now=tonumber(redis.call('TIME')[1])
local id=redis.call('ZRANGEBYSCORE','leases','-inf',now,'LIMIT',0,1)[1]
if not id then
 local cursor=redis.call('GET','cursor') or '0-0'
 local rows=redis.call('XRANGE','events','('..cursor,'+','COUNT',ARGV[1])
 if #rows==0 then return nil end
 id=ARGV[2]
 local last=rows[#rows][1]
 redis.call('HSET','ranges',id,rows[1][1]..'/'..last)
 redis.call('SET','cursor',last)
end
redis.call('ZADD','leases',now+90,id)
redis.call('HSET','owners',id,ARGV[2])
return {id,redis.call('HGET','ranges',id)}
"""


async def claim():
    owner = secrets.token_hex(16)
    leased = await queue.eval(CLAIM, 0, BATCH_SIZE, owner)
    if not leased:
        return None
    token, bounds = leased
    rows = await queue.xrange("events", *bounds.split("/"))
    return token, owner, rows


FINISH = """
local id=ARGV[1]
if redis.call('HGET','owners',id)~=ARGV[2] then return 0 end
if ARGV[3]=='dead' then
 redis.call('SET','dead:'..id,ARGV[4],'EX',604800)
 redis.call('ZADD','dead',redis.call('TIME')[1],id)
end
for i=5,#ARGV,1000 do
 redis.call('XDEL','events',unpack(ARGV,i,math.min(i+999,#ARGV)))
end
redis.call('HDEL','ranges',id)
redis.call('HDEL','owners',id)
redis.call('ZREM','leases',id)
return 1
"""


async def finish(token, owner, rows, dead=""):
    return await queue.eval(
        FINISH,
        0,
        token,
        owner,
        "dead" if dead else "ok",
        dead,
        *(row[0] for row in rows),
    )
