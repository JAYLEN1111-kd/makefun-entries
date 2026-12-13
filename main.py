import os

name = [f for f in os.listdir('/input') if f.endswith('.in')][0]
data = open('/input/' + name, 'rb').read()
nl = data.find(b'\n')
t = int(data[:nl])
pos = nl + 1
out = []
for _ in range(t):
    nl = data.find(b'\n', pos)
    sp = data.find(b' ', pos)
    r = int(data[pos:sp])
    c = int(data[sp + 1:nl])
    pos = nl + 1
    w = c + 2
    stride = c + 1
    # Padded grid: a wall border removes every bounds/column check in the BFS.
    g = bytearray(b'#' * (w * (r + 2)))
    off = w + 1
    p = pos
    for _ in range(r):
        g[off:off + c] = data[p:p + c]
        off += w
        p += stride
    si = data.find(b'S', pos, p) - pos
    ei = data.find(b'E', pos, p) - pos
    pos = p
    s = si // stride * w + si % stride + w + 1
    e = ei // stride * w + ei % stride + w + 1
    # Bidirectional level BFS, always expanding the smaller frontier.
    # dist: 0 = unseen, d+1 = d steps from S, -(d+1) = d steps from E.
    dist = [0] * len(g)
    dist[s] = 1
    dist[e] = -1
    fa = [s]
    fb = [e]
    da = db = 0
    ans = -1
    while fa and fb and ans < 0:
        if len(fa) <= len(fb):
            da += 1
            nd = da + 1
            nxt = []
            ap = nxt.append
            for cell in fa:
                for q in (cell - 1, cell + 1, cell - w, cell + w):
                    d = dist[q]
                    if d == 0:
                        if g[q] != 35:
                            dist[q] = nd
                            ap(q)
                    elif d < 0:
                        ans = da - d - 1
                        break
                if ans >= 0:
                    break
            fa = nxt
        else:
            db += 1
            nd = -db - 1
            nxt = []
            ap = nxt.append
            for cell in fb:
                for q in (cell - 1, cell + 1, cell - w, cell + w):
                    d = dist[q]
                    if d == 0:
                        if g[q] != 35:
                            dist[q] = nd
                            ap(q)
                    elif d > 0:
                        ans = db + d - 1
                        break
                if ans >= 0:
                    break
            fb = nxt
    out.append(str(ans))
open('/output/' + name[:-3] + '.out', 'w').write('\n'.join(out) + '\n')
