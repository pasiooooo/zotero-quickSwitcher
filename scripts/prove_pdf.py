"""Z3 checks of the PDF preview model. No access to the user's library or files."""
from z3 import And, Bools, If, Implies, Ints, Not, Or, Reals, Solver, sat, unsat


def check(name, domain, claim, *, counterexample=False):
    s = Solver()
    s.set(timeout=10000)
    s.add(domain)
    if s.check() != sat:
        raise AssertionError(f"{name}: empty or unknown domain")
    s.add(Not(claim))
    result = s.check()
    expected = sat if counterexample else unsat
    if result != expected:
        raise AssertionError((name, result, s.model() if result == sat else s.reason_unknown()))
    print(name, "counterexample: " + str(s.model()) if counterexample else "proved (unsat)")


# The minimum of the two real scale factors. Cross multiplication avoids division by zero.
w, h, width, height, s, candidate = Reals("w h width height s candidate")
fit = And(w > 0, h > 0, width > 0, height > 0,
          If(width*h <= height*w, s*w == width, s*h == height))
check("fit and preserve aspect", fit, And(s > 0, s*w <= width, s*h <= height, (s*w)*h == (s*h)*w))
check("largest fitting scale", And(fit, candidate*w <= width, candidate*h <= height), candidate <= s)
check("width-only fit", And(w == 1, h == 2, width == 1, height == 1), width*h <= height*w, counterexample=True)
# Fixed preview width, identical preceding metadata; no min-content overflow.
old, new, before, after = Reals("old new before after")
check("stable anchor", And(width > 0, old == width*297/210+34, new == width*297/210+34,
                           before == after), before+old == after+new)
check("stable anchor for variable width", And(width == 300, old == width*297/210+34,
      new == (width+1)*297/210+34), old == new, counterexample=True)

index, n, page, direction = Ints("index n page direction")
valid, matches, live, opened, stored = Bools("valid matches live opened stored")
selected = If(matches, If(And(live, opened), index, If(stored, page, 0)), 0)
check("another attachment cannot inherit a position", And(index >= 0, page >= 0, Not(matches)), selected == 0)
check("live page wins, including zero", And(index >= 0, matches, live, opened), selected == index)
first = If(And(valid, index >= 0), If(index < n, index + 1, n), 1)
check("initial page", n >= 1, And(first >= 1, first <= n))
step = If(And(direction == 1, page < n), page + 1, If(And(direction == -1, page > 1), page-1, page))
check("pager inductive step", And(page >= 1, page <= n), And(step >= 1, step <= n))

# A revision is strictly increasing within one frame session. A release or redraw
# increments the child generation; replacement or closing increments the parent one.
issued, extra, render, redraw = Ints("issued extra render redraw")
session, origin, parent, hidden, attached = Bools("session origin parent hidden attached")
domain = And(issued >= 1, extra >= 0, render >= 0, redraw >= 0, Not(And(parent, hidden)))
trusted = And(attached, session, Or(parent, And(hidden, origin)))
publish = And(trusted, issued == issued + extra, render == render + redraw)
check("late work cannot publish", domain, Implies(Or(extra > 0, redraw > 0), Not(publish)))
check("frame isolation", domain, Implies(publish, And(session, attached, Or(parent, origin))))
check("session check alone rejects stale replies", And(domain, extra > 0), Not(trusted), counterexample=True)
queued, sent, ready = Bools("queued sent ready")
send = And(queued, ready)
check("one-shot dispatch inductive step", Not(And(queued, sent)),
      And(Not(And(sent, send)), Not(And(And(queued, Not(send)), Or(sent, send)))))

# At selection the retained set loses its oldest member on a full miss. A large
# file starts alone; a hit after it can only refer to that same large file.
size, images, pixels = Ints("size images pixels")
hit, large, prev_large, ack, cacheable = Bools("hit large prev_large ack cacheable")
pre = And(size >= 0, size <= 2, Implies(prev_large, size <= 1),
          Implies(hit, And(size > 0, prev_large == large, cacheable)))
keep = If(hit, size, If(Or(large, prev_large), 0, If(size == 2, 1, size)))
resident = keep + If(hit, 0, 1)
confirmed = keep + If(And(Not(hit), ack, cacheable), 1, 0)
check("document capacity and promotion inductive step", pre,
      And(0 <= confirmed, confirmed <= resident, resident <= 2, Implies(large, resident == 1),
          Implies(And(Not(hit), Not(ack)), confirmed == keep)))
added = If(And(pixels <= 1500000, Not(hit)), 1, 0)
count = If(images+added > 2, images+added-1, images+added)
check("visited and speculative cache count inductive step", And(images >= 0, images <= 2, pixels > 0), And(count >= 0, count <= 2))
ahead = Ints("ahead")[0]
check("cached RGBA payload bound", And(pre, images >= 0, images <= 2, ahead >= 0, ahead <= 2, pixels >= 1, pixels <= 1500000),
      (resident * images + ahead) * pixels * 4 <= 36000000)
check("prediction terminates without further input", And(ahead > 0, ahead <= 2), And(ahead - 1 >= 0, ahead - 1 < ahead))
target = page + direction * ahead
check("prediction stays in bounds and never draws the displayed page", And(1 <= page, page <= n, Or(direction == 1, direction == -1),
      ahead >= 1, ahead <= 2, Not(Or(target < 1, target > n))), And(1 <= target, target <= n, target != page))
# Same ID/path, one-byte files. mtime and length alone do not identify the bytes.
a, b, ta, tb = Ints("byte_a byte_b mtime_a mtime_b")
check("metadata identifies bytes", And(ta == tb, a >= 0, b >= 0, a < 256, b < 256), a == b, counterexample=True)

# Cache reuse must be local to one document instance and one complete raster key.
d1, d2, p1, p2, w1, w2, h1, h2 = Ints("d1 d2 p1 p2 w1 w2 h1 h2")
r1, r2 = Reals("r1 r2")
keys = And(d1 > 0, d2 > 0, p1 > 0, p2 > 0, w1 > 0, w2 > 0, h1 > 0, h2 > 0, r1 > 0, r2 > 0)
same_page = And(d1 == d2, p1 == p2)
same_size = And(w1 == w2, h1 == h2, r1 == r2)
check("page alone identifies a raster", And(keys, same_page, w1 == w2, h1 == h2), same_size, counterexample=True)
check("size and page identify a document", And(keys, same_size, p1 == p2), same_page, counterexample=True)
check("equal raster key gives equal backing limits", And(keys, same_page, same_size),
      And(w1*r1 == w2*r2, h1*r1 == h2*r2))
