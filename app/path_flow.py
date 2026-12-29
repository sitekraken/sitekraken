from collections import Counter, defaultdict
from itertools import pairwise


def path_flow(rows):
    """Aggregate distinct page changes within sampled tab journeys."""
    journeys = defaultdict(list)
    for row in rows:
        journeys[row["journey"]].append((row["seq"], row["path"]))

    count = 0
    transitions = Counter()
    for journey in journeys.values():
        path = []
        for _, page in sorted(set(journey)):
            if not path or path[-1] != page:
                path.append(page)
        if len(path) < 2:
            continue
        count += 1
        for index, (source, target) in enumerate(pairwise(path)):
            transitions[index, source, target] += 1

    return {
        "journeys": count,
        "links": [
            {"step": step, "source": source, "target": target, "count": hits}
            for (step, source, target), hits in sorted(transitions.items())
        ],
    }
