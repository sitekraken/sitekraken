import React, { useMemo, useState } from "react";

const colors = [
  "#3169e8",
  "#168773",
  "#985cc7",
  "#bd5a28",
  "#cc4a79",
  "#66758c",
];
const columnWidth = 200;
const chartHeight = 292;
const gap = 16;

function layout(links) {
  const columns = Array.from(
    { length: Math.max(...links.map((link) => link.step)) + 2 },
    () => new Map(),
  );
  function node(step, name) {
    const column = columns[step];
    if (!column.has(name))
      column.set(name, { step, name, incoming: 0, outgoing: 0 });
    return column.get(name);
  }

  const connections = links.map((link) => {
    const from = node(link.step, link.source);
    const to = node(link.step + 1, link.target);
    from.outgoing += link.count;
    to.incoming += link.count;
    return { ...link, from, to };
  });
  const size = (node) => Math.max(node.incoming, node.outgoing);
  const height = Math.max(
    chartHeight,
    ...columns.map((column) => column.size * 26),
  );
  const scale = Math.min(
    ...columns.map((column) => {
      const total = [...column.values()].reduce(
        (sum, node) => sum + size(node),
        0,
      );
      return (height - (column.size - 1) * gap) / total;
    }),
  );
  const nodes = columns.flatMap((column) => {
    let y = 34;
    return [...column.values()]
      .sort((a, b) => size(b) - size(a) || a.name.localeCompare(b.name))
      .map((node, index) => {
        Object.assign(node, {
          x: node.step * columnWidth + 12,
          y,
          height: scale * size(node),
          color: colors[index % colors.length],
          inOffset: 0,
          outOffset: 0,
        });
        y += node.height + gap;
        return node;
      });
  });
  connections.sort(
    (a, b) => a.step - b.step || a.from.y - b.from.y || a.to.y - b.to.y,
  );
  return {
    columns,
    height,
    nodes,
    ribbons: connections.map((link) => {
      const { from, to } = link;
      const thickness = scale * link.count;
      const start = from.y + from.outOffset + thickness / 2;
      const end = to.y + to.inOffset + thickness / 2;
      from.outOffset += thickness;
      to.inOffset += thickness;
      const middle = (from.x + to.x) / 2;
      return {
        ...link,
        thickness,
        curve: `M ${from.x + 9} ${start} C ${middle} ${start}, ${middle} ${end}, ${to.x} ${end}`,
      };
    }),
  };
}

export function PathFlow({ flow }) {
  const [active, setActive] = useState(null);
  const diagram = useMemo(
    () => (flow?.links.length ? layout(flow.links) : null),
    [flow],
  );
  if (!diagram)
    return <p>No page-to-page transitions recorded in this period.</p>;

  const { columns, height, nodes, ribbons } = diagram;
  const current = ribbons[active];
  return (
    <>
      <p>
        {flow.journeys.toLocaleString()} sampled journeys with page changes.
        Wider bands represent more transitions.
      </p>
      <div
        className="path-flow-scroll"
        role="region"
        aria-label="Scrollable page flow chart"
        tabIndex={0}
      >
        <svg
          width={columnWidth * columns.length}
          height={height + 45}
          aria-label="Page transitions by step"
        >
          {columns.map((_, index) => (
            <text
              className="path-flow-step"
              key={index}
              x={index * columnWidth + 12}
              y={18}
            >
              {index === 0 ? "First observed page" : "Page " + (index + 1)}
            </text>
          ))}
          {ribbons.map((link, index) => {
            const description = `Page ${link.step + 1}: ${link.source} to ${link.target}, ${link.count.toLocaleString()} transitions`;
            return (
              <path
                className={active === index ? "active" : undefined}
                key={index}
                d={link.curve}
                stroke={link.from.color}
                strokeWidth={link.thickness}
                tabIndex={0}
                role="img"
                aria-label={description}
                onFocus={() => setActive(index)}
                onPointerEnter={() => setActive(index)}
                onClick={() => setActive(index)}
              >
                <title>{description}</title>
              </path>
            );
          })}
          {nodes.map((node) => (
            <g key={node.step + ":" + node.name} pointerEvents="none">
              <rect
                x={node.x}
                y={node.y}
                width={9}
                height={node.height}
                rx={2}
                fill={node.color}
              />
              <text
                x={node.x + 15}
                y={node.y + Math.min(17, node.height / 2 + 4)}
              >
                {node.name.length > 22
                  ? node.name.slice(0, 21) + "…"
                  : node.name}
                <title>{node.name}</title>
              </text>
            </g>
          ))}
        </svg>
      </div>
      <p className="path-flow-detail" aria-live="polite">
        {current ? (
          <>
            Page {current.step + 1} · <b>{current.source}</b> →{" "}
            <b>{current.target}</b> · {current.count.toLocaleString()}{" "}
            transitions
          </>
        ) : (
          "Hover, tap, or focus a band to see its page paths and count."
        )}
      </p>
    </>
  );
}
