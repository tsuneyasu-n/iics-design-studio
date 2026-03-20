"use client";

import { useState, useEffect, useCallback } from "react";

/* ===== Types ===== */
interface DiagramNode {
  id: string;
  icon: string;
  label: string;
  sublabel: string;
  color: string;
  borderColor: string;
}

interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}

interface DiagramRegion {
  id: string;       // mermaid subgraph ID (e.g. SRC, IICS, TGT)
  label: string;    // display label
  nodeIds: string[];
  color: string;
  borderColor: string;
}

interface MermaidEditorProps {
  mermaid: string;
  onChange: (mermaid: string) => void;
}

/* ===== Preset node templates ===== */
const NODE_PRESETS = [
  { icon: "\u{1F4C1}", label: "\u30D5\u30A1\u30A4\u30EB", sublabel: "CSV/TSV", color: "#e3f2fd", borderColor: "#1565c0" },
  { icon: "\u2601\uFE0F", label: "Salesforce", sublabel: "SOQL\u5B9F\u884C", color: "#e3f2fd", borderColor: "#1565c0" },
  { icon: "\u{1F5C4}\uFE0F", label: "\u30C7\u30FC\u30BF\u30D9\u30FC\u30B9", sublabel: "SQL\u5B9F\u884C", color: "#e3f2fd", borderColor: "#1565c0" },
  { icon: "\u{1F310}", label: "REST API", sublabel: "HTTP GET/POST", color: "#e3f2fd", borderColor: "#1565c0" },
  { icon: "\u2699\uFE0F", label: "Mapping Task", sublabel: "\u5909\u63DB\u30FB\u30DE\u30C3\u30D4\u30F3\u30B0", color: "#fff3e0", borderColor: "#ef6c00" },
  { icon: "\u{1F4CB}", label: "Taskflow", sublabel: "\u30AA\u30FC\u30B1\u30B9\u30C8\u30EC\u30FC\u30B7\u30E7\u30F3", color: "#f3e5f5", borderColor: "#7b1fa2" },
  { icon: "\u{1F504}", label: "Sync Task", sublabel: "\u540C\u671F\u51E6\u7406", color: "#fff3e0", borderColor: "#ef6c00" },
  { icon: "\u{1F4E4}", label: "\u30BF\u30FC\u30B2\u30C3\u30C8", sublabel: "\u51FA\u529B\u5148", color: "#e8f5e9", borderColor: "#2e7d32" },
];

const COLOR_OPTIONS = [
  { label: "\u9752\uFF08\u30BD\u30FC\u30B9\u7CFB\uFF09", fill: "#e3f2fd", stroke: "#1565c0" },
  { label: "\u30AA\u30EC\u30F3\u30B8\uFF08\u51E6\u7406\u7CFB\uFF09", fill: "#fff3e0", stroke: "#ef6c00" },
  { label: "\u7DD1\uFF08\u30BF\u30FC\u30B2\u30C3\u30C8\u7CFB\uFF09", fill: "#e8f5e9", stroke: "#2e7d32" },
  { label: "\u7D2B\uFF08\u5236\u5FA1\u7CFB\uFF09", fill: "#f3e5f5", stroke: "#7b1fa2" },
  { label: "\u8D64\uFF08\u30A8\u30E9\u30FC\u7CFB\uFF09", fill: "#ffebee", stroke: "#c62828" },
  { label: "\u9EC4\uFF08\u4E2D\u9593\u7CFB\uFF09", fill: "#fffde7", stroke: "#f57f17" },
];

const REGION_COLOR_OPTIONS = [
  { label: "\u9752\uFF08\u30BD\u30FC\u30B9\uFF09", fill: "#e8f4fd", stroke: "#1976d2" },
  { label: "\u30AA\u30EC\u30F3\u30B8\uFF08\u57FA\u76E4\uFF09", fill: "#fff8e1", stroke: "#ff8f00" },
  { label: "\u7DD1\uFF08\u30BF\u30FC\u30B2\u30C3\u30C8\uFF09", fill: "#e8f5e9", stroke: "#388e3c" },
  { label: "\u7D2B", fill: "#f3e5f5", stroke: "#7b1fa2" },
  { label: "\u30B0\u30EC\u30FC", fill: "#f5f5f5", stroke: "#757575" },
];

const REGION_PRESETS: { label: string; id: string; color: string; borderColor: string }[] = [
  { label: "\u30BD\u30FC\u30B9\u5074", id: "SRC", color: "#e8f4fd", borderColor: "#1976d2" },
  { label: "\u30C7\u30FC\u30BF\u9023\u643A\u57FA\u76E4\uFF08IICS / IDMC\uFF09", id: "IICS", color: "#fff8e1", borderColor: "#ff8f00" },
  { label: "\u30BF\u30FC\u30B2\u30C3\u30C8\u5074", id: "TGT", color: "#e8f5e9", borderColor: "#388e3c" },
];

/* ===== Parse existing mermaid code to nodes/edges/regions ===== */
function parseNodeContent(id: string, content: string, nodeMap: Map<string, DiagramNode>) {
  if (nodeMap.has(id)) return;
  const parts = content.split("<br/>");
  const firstPart = parts[0].trim();
  const sublabel = parts[1]?.trim() || "";
  const emojiMatch = firstPart.match(/^([\p{Emoji_Presentation}\p{Emoji}\u200d]+)\s*(.*)/u);
  const icon = emojiMatch ? emojiMatch[1] : "";
  const label = emojiMatch ? emojiMatch[2] : firstPart;
  nodeMap.set(id, { id, icon, label, sublabel, color: "#e3f2fd", borderColor: "#1565c0" });
}

function parseMermaid(code: string): { nodes: DiagramNode[]; edges: DiagramEdge[]; regions: DiagramRegion[] } {
  const edges: DiagramEdge[] = [];
  const nodeMap = new Map<string, DiagramNode>();
  const regions: DiagramRegion[] = [];

  if (!code) return { nodes: [], edges, regions };

  const lines = code.split("\n").map((l) => l.trim()).filter(Boolean);

  let currentRegionId: string | null = null;
  let currentRegionLabel: string | null = null;
  let currentRegionNodeIds: string[] = [];

  for (const line of lines) {
    if (line.startsWith("graph") || line.startsWith("%%")) continue;

    // Match subgraph: subgraph ID["Label"] or subgraph ID[Label] or subgraph Label
    const subgraphWithIdQuoted = line.match(/^subgraph\s+(\w+)\s*\[\s*"([^"]+)"\s*\]/);
    const subgraphWithId = line.match(/^subgraph\s+(\w+)\s*\[\s*([^\]]+)\s*\]/);
    const subgraphSimple = line.match(/^subgraph\s+(.+)$/);

    if (subgraphWithIdQuoted) {
      currentRegionId = subgraphWithIdQuoted[1];
      currentRegionLabel = subgraphWithIdQuoted[2].trim();
      currentRegionNodeIds = [];
      continue;
    } else if (subgraphWithId) {
      currentRegionId = subgraphWithId[1];
      currentRegionLabel = subgraphWithId[2].trim();
      currentRegionNodeIds = [];
      continue;
    } else if (subgraphSimple) {
      const txt = subgraphSimple[1].trim();
      currentRegionId = txt.replace(/[^a-zA-Z0-9]/g, "_");
      currentRegionLabel = txt;
      currentRegionNodeIds = [];
      continue;
    }

    // Match subgraph end
    if (line === "end") {
      if (currentRegionLabel !== null) {
        regions.push({
          id: currentRegionId || `R${regions.length + 1}`,
          label: currentRegionLabel,
          nodeIds: [...currentRegionNodeIds],
          color: "#f5f5f5",
          borderColor: "#757575",
        });
        currentRegionId = null;
        currentRegionLabel = null;
        currentRegionNodeIds = [];
      }
      continue;
    }

    // Match style: style ID fill:#xxx,stroke:#yyy (works for nodes AND subgraphs)
    const styleMatch = line.match(/^style\s+(\w+)\s+fill:(#\w+),stroke:(#\w+)/);
    if (styleMatch) {
      const targetId = styleMatch[1];
      if (nodeMap.has(targetId)) {
        const node = nodeMap.get(targetId)!;
        node.color = styleMatch[2];
        node.borderColor = styleMatch[3];
      }
      // Also check if it's a region style
      const region = regions.find((r) => r.id === targetId);
      if (region) {
        region.color = styleMatch[2];
        region.borderColor = styleMatch[3];
      }
      continue;
    }

    // Extract all node definitions [content] from the line
    const nodeRegex = /(\w+)\[([^\]]+)\]/g;
    let match;
    while ((match = nodeRegex.exec(line)) !== null) {
      parseNodeContent(match[1], match[2], nodeMap);
      if (currentRegionLabel !== null) {
        currentRegionNodeIds.push(match[1]);
      }
    }

    // Bare node IDs inside subgraphs
    if (currentRegionLabel !== null) {
      const bareNodeMatch = line.match(/^(\w+)$/);
      if (bareNodeMatch && !line.startsWith("style") && !line.startsWith("end")) {
        currentRegionNodeIds.push(bareNodeMatch[1]);
      }
    }

    // Extract edges: A --> B, A -->|label| B, A -.-> B (dashed)
    const edgeRegex = /(\w+)(?:\[[^\]]*\])?\s*(-\.->|-->)(?:\|([^|]*)\|)?\s*(\w+)/g;
    let edgeMatch;
    while ((edgeMatch = edgeRegex.exec(line)) !== null) {
      edges.push({
        from: edgeMatch[1],
        to: edgeMatch[4],
        label: edgeMatch[3] || undefined,
        dashed: edgeMatch[2] === "-..->",
      });
    }
  }

  // Auto-assign region colors based on presets
  for (const r of regions) {
    const preset = REGION_PRESETS.find(
      (p) => r.id === p.id || r.label.includes(p.label) || p.label.includes(r.label)
    );
    if (preset && r.color === "#f5f5f5") {
      r.color = preset.color;
      r.borderColor = preset.borderColor;
    }
  }

  return { nodes: Array.from(nodeMap.values()), edges, regions };
}

/* ===== Generate mermaid code from nodes/edges/regions ===== */
function generateMermaid(nodes: DiagramNode[], edges: DiagramEdge[], regions: DiagramRegion[]): string {
  if (nodes.length === 0) return "";

  const lines: string[] = ["graph LR"];

  // Output subgraphs in order: source → IICS → target (for proper LR layout)
  for (const r of regions) {
    const regionNodes = nodes.filter((n) => r.nodeIds.includes(n.id));
    if (regionNodes.length === 0) continue;
    lines.push(`    subgraph ${r.id}["${r.label}"]`);
    for (const n of regionNodes) {
      const iconPart = n.icon ? `${n.icon} ` : "";
      const sublabelPart = n.sublabel ? `<br/>${n.sublabel}` : "";
      lines.push(`        ${n.id}[${iconPart}${n.label}${sublabelPart}]`);
    }
    lines.push("    end");
  }

  // Nodes NOT in any region
  const regionNodeIds = new Set(regions.flatMap((r) => r.nodeIds));
  for (const n of nodes) {
    if (regionNodeIds.has(n.id)) continue;
    const iconPart = n.icon ? `${n.icon} ` : "";
    const sublabelPart = n.sublabel ? `<br/>${n.sublabel}` : "";
    lines.push(`    ${n.id}[${iconPart}${n.label}${sublabelPart}]`);
  }

  // Edges: solid data flow first, then dashed control flow
  const solidEdges = edges.filter((e) => !e.dashed);
  const dashedEdges = edges.filter((e) => e.dashed);
  for (const e of solidEdges) {
    const arrow = "-->";
    if (e.label) {
      lines.push(`    ${e.from} ${arrow}|${e.label}| ${e.to}`);
    } else {
      lines.push(`    ${e.from} ${arrow} ${e.to}`);
    }
  }
  for (const e of dashedEdges) {
    const arrow = "-.->";
    if (e.label) {
      lines.push(`    ${e.from} ${arrow}|${e.label}| ${e.to}`);
    } else {
      lines.push(`    ${e.from} ${arrow} ${e.to}`);
    }
  }

  // Node styles
  for (const n of nodes) {
    lines.push(`    style ${n.id} fill:${n.color},stroke:${n.borderColor},stroke-width:1px,color:#333`);
  }

  // Region (subgraph) styles
  for (const r of regions) {
    const regionNodes = nodes.filter((n) => r.nodeIds.includes(n.id));
    if (regionNodes.length === 0) continue;
    lines.push(`    style ${r.id} fill:${r.color},stroke:${r.borderColor},stroke-width:2px,color:#333`);
  }

  return lines.join("\n");
}

/* ===== Main Component ===== */
export default function MermaidEditor({ mermaid, onChange }: MermaidEditorProps) {
  const [nodes, setNodes] = useState<DiagramNode[]>([]);
  const [edges, setEdges] = useState<DiagramEdge[]>([]);
  const [regions, setRegions] = useState<DiagramRegion[]>([]);
  const [showRaw, setShowRaw] = useState(false);
  const [edgeFrom, setEdgeFrom] = useState("");
  const [edgeTo, setEdgeTo] = useState("");

  // Parse on mount
  useEffect(() => {
    const { nodes: parsedNodes, edges: parsedEdges, regions: parsedRegions } = parseMermaid(mermaid);
    if (parsedNodes.length > 0) {
      setNodes(parsedNodes);
      setEdges(parsedEdges);
      setRegions(parsedRegions);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Regenerate mermaid when nodes/edges/regions change
  const regenerate = useCallback(() => {
    const code = generateMermaid(nodes, edges, regions);
    onChange(code);
  }, [nodes, edges, regions, onChange]);

  useEffect(() => {
    if (nodes.length > 0) {
      regenerate();
    }
  }, [nodes, edges, regions, regenerate]);

  // Render mermaid preview
  useEffect(() => {
    const el = document.getElementById("mermaid-editor-preview");
    if (!el) return;
    const code = generateMermaid(nodes, edges, regions);
    if (!code) {
      el.innerHTML = '<div class="text-slate-400 text-sm">\u30CE\u30FC\u30C9\u3092\u8FFD\u52A0\u3057\u3066\u304F\u3060\u3055\u3044</div>';
      return;
    }
    import("mermaid").then((m) => {
      m.default.initialize({ startOnLoad: false, theme: "default", securityLevel: "loose" });
      const svgId = "mermaid-editor-svg-" + Date.now();
      m.default.render(svgId, code).then(({ svg }) => {
        el.innerHTML = svg;
      }).catch(() => {
        el.innerHTML = `<pre class="text-xs text-red-500">\u56F3\u306E\u751F\u6210\u306B\u5931\u6557\u3057\u307E\u3057\u305F</pre>`;
      });
    });
  }, [nodes, edges, regions]);

  const nextId = () => {
    const used = new Set(nodes.map((n) => n.id));
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (const c of letters) {
      if (!used.has(c)) return c;
    }
    return `N${nodes.length + 1}`;
  };

  const addNodeFromPreset = (preset: typeof NODE_PRESETS[0]) => {
    const id = nextId();
    setNodes([...nodes, { id, ...preset }]);
  };

  const updateNode = (idx: number, field: keyof DiagramNode, value: string) => {
    const arr = [...nodes];
    arr[idx] = { ...arr[idx], [field]: value };
    setNodes(arr);
  };

  const removeNode = (idx: number) => {
    const nodeId = nodes[idx].id;
    setNodes(nodes.filter((_, i) => i !== idx));
    setEdges(edges.filter((e) => e.from !== nodeId && e.to !== nodeId));
    setRegions(regions.map((r) => ({ ...r, nodeIds: r.nodeIds.filter((id) => id !== nodeId) })));
  };

  const addEdge = () => {
    if (edgeFrom && edgeTo && edgeFrom !== edgeTo) {
      const exists = edges.some((e) => e.from === edgeFrom && e.to === edgeTo);
      if (!exists) {
        setEdges([...edges, { from: edgeFrom, to: edgeTo }]);
      }
      setEdgeFrom("");
      setEdgeTo("");
    }
  };

  const removeEdge = (idx: number) => {
    setEdges(edges.filter((_, i) => i !== idx));
  };

  const toggleEdgeDashed = (idx: number) => {
    const arr = [...edges];
    arr[idx] = { ...arr[idx], dashed: !arr[idx].dashed };
    setEdges(arr);
  };

  // --- Region management ---
  const addRegionFromPreset = (preset: typeof REGION_PRESETS[0]) => {
    const exists = regions.some((r) => r.id === preset.id || r.label === preset.label);
    if (exists) return;
    setRegions([...regions, { id: preset.id, label: preset.label, nodeIds: [], color: preset.color, borderColor: preset.borderColor }]);
  };

  const addCustomRegion = () => {
    const label = prompt("\u9818\u57DF\u540D\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044");
    if (!label) return;
    const id = "R_" + Date.now();
    setRegions([...regions, { id, label, nodeIds: [], color: "#f5f5f5", borderColor: "#757575" }]);
  };

  const removeRegion = (idx: number) => {
    setRegions(regions.filter((_, i) => i !== idx));
  };

  const updateRegionLabel = (idx: number, label: string) => {
    const arr = [...regions];
    arr[idx] = { ...arr[idx], label };
    setRegions(arr);
  };

  const updateRegionColor = (idx: number, fill: string, stroke: string) => {
    const arr = [...regions];
    arr[idx] = { ...arr[idx], color: fill, borderColor: stroke };
    setRegions(arr);
  };

  const moveRegion = (idx: number, dir: -1 | 1) => {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= regions.length) return;
    const arr = [...regions];
    [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
    setRegions(arr);
  };

  const toggleNodeInRegion = (regionIdx: number, nodeId: string) => {
    const arr = [...regions];
    const region = arr[regionIdx];
    for (let i = 0; i < arr.length; i++) {
      if (i !== regionIdx) {
        arr[i] = { ...arr[i], nodeIds: arr[i].nodeIds.filter((id) => id !== nodeId) };
      }
    }
    if (region.nodeIds.includes(nodeId)) {
      arr[regionIdx] = { ...region, nodeIds: region.nodeIds.filter((id) => id !== nodeId) };
    } else {
      arr[regionIdx] = { ...region, nodeIds: [...region.nodeIds, nodeId] };
    }
    setRegions(arr);
  };

  const getNodeRegion = (nodeId: string): number => {
    return regions.findIndex((r) => r.nodeIds.includes(nodeId));
  };

  return (
    <div className="space-y-4">
      {/* Preview */}
      <div
        id="mermaid-editor-preview"
        className="flex justify-center min-h-[140px] items-center border border-slate-200 rounded-lg bg-white p-4 overflow-x-auto"
      >
        <span className="text-slate-400 text-sm">{"\u30CE\u30FC\u30C9\u3092\u8FFD\u52A0\u3057\u3066\u304F\u3060\u3055\u3044"}</span>
      </div>

      {/* Node presets */}
      <div>
        <label className="block text-xs text-slate-500 mb-2 font-medium">{"\u30CE\u30FC\u30C9\u3092\u8FFD\u52A0"}</label>
        <div className="flex gap-2 flex-wrap">
          {NODE_PRESETS.map((preset, i) => (
            <button
              key={i}
              onClick={() => addNodeFromPreset(preset)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-blue-300 transition-colors flex items-center gap-1"
            >
              <span>{preset.icon}</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Region management */}
      <div>
        <label className="block text-xs text-slate-500 mb-2 font-medium">{"\u9818\u57DF\uFF08\u30B5\u30D6\u30B0\u30E9\u30D5\uFF09"}</label>
        <div className="flex gap-2 flex-wrap mb-3">
          {REGION_PRESETS.map((preset, i) => (
            <button
              key={i}
              onClick={() => addRegionFromPreset(preset)}
              disabled={regions.some((r) => r.id === preset.id || r.label === preset.label)}
              className="px-3 py-1.5 text-xs border border-dashed rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              style={{ borderColor: preset.borderColor, color: preset.borderColor }}
            >
              + {preset.label}
            </button>
          ))}
          <button
            onClick={addCustomRegion}
            className="px-3 py-1.5 text-xs border border-dashed border-slate-300 rounded-lg hover:bg-slate-50 hover:border-blue-300 transition-colors"
          >
            + {"\u30AB\u30B9\u30BF\u30E0\u9818\u57DF"}
          </button>
        </div>

        {regions.length > 0 && (
          <div className="space-y-3">
            {regions.map((region, rIdx) => (
              <div
                key={region.id}
                className="border-2 rounded-lg p-3"
                style={{ borderColor: region.borderColor, backgroundColor: region.color + "40" }}
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex gap-0.5">
                    <button
                      onClick={() => moveRegion(rIdx, -1)}
                      disabled={rIdx === 0}
                      className="text-xs text-slate-400 hover:text-slate-600 disabled:opacity-20 px-1"
                      title={"\u5DE6\u3078\u79FB\u52D5"}
                    >{"\u25C0"}</button>
                    <button
                      onClick={() => moveRegion(rIdx, 1)}
                      disabled={rIdx === regions.length - 1}
                      className="text-xs text-slate-400 hover:text-slate-600 disabled:opacity-20 px-1"
                      title={"\u53F3\u3078\u79FB\u52D5"}
                    >{"\u25B6"}</button>
                  </div>
                  <input
                    value={region.label}
                    onChange={(e) => updateRegionLabel(rIdx, e.target.value)}
                    className="flex-1 border border-slate-200 rounded px-2 py-0.5 text-sm bg-white font-medium"
                  />
                  <select
                    value={`${region.color}|${region.borderColor}`}
                    onChange={(e) => {
                      const [fill, stroke] = e.target.value.split("|");
                      updateRegionColor(rIdx, fill, stroke);
                    }}
                    className="w-28 border border-slate-200 rounded px-1 py-0.5 text-xs bg-white"
                  >
                    {REGION_COLOR_OPTIONS.map((c) => (
                      <option key={c.fill} value={`${c.fill}|${c.stroke}`}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => removeRegion(rIdx)} className="text-red-400 hover:text-red-600 text-xs">
                    {"\u2715"}
                  </button>
                </div>
                {nodes.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap">
                    {nodes.map((node) => {
                      const inThisRegion = region.nodeIds.includes(node.id);
                      const inOtherRegion = !inThisRegion && getNodeRegion(node.id) >= 0;
                      return (
                        <button
                          key={node.id}
                          onClick={() => toggleNodeInRegion(rIdx, node.id)}
                          className={`px-2 py-1 text-xs rounded border transition-colors ${
                            inThisRegion
                              ? "bg-white border-blue-400 text-blue-800 font-medium shadow-sm"
                              : inOtherRegion
                              ? "bg-slate-100 border-slate-200 text-slate-400 line-through"
                              : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                          }`}
                          title={inOtherRegion ? "\u4ED6\u306E\u9818\u57DF\u306B\u6240\u5C5E\u4E2D" : ""}
                        >
                          {node.icon} {node.label} ({node.id})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Node list */}
      {nodes.length > 0 && (
        <div>
          <label className="block text-xs text-slate-500 mb-2 font-medium">{"\u30CE\u30FC\u30C9\u4E00\u89A7"}</label>
          <div className="space-y-2">
            {nodes.map((node, i) => {
              const rIdx = getNodeRegion(node.id);
              const regionLabel = rIdx >= 0 ? regions[rIdx].label : null;
              return (
                <div key={i} className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2">
                  <span
                    className="w-8 h-8 rounded flex items-center justify-center text-sm font-bold shrink-0"
                    style={{ backgroundColor: node.color, borderColor: node.borderColor, borderWidth: 2, borderStyle: "solid" }}
                  >
                    {node.id}
                  </span>
                  <input
                    value={node.icon}
                    onChange={(e) => updateNode(i, "icon", e.target.value)}
                    className="w-10 border border-slate-200 rounded px-1 py-0.5 text-center text-sm"
                    title={"\u30A2\u30A4\u30B3\u30F3"}
                  />
                  <input
                    value={node.label}
                    onChange={(e) => updateNode(i, "label", e.target.value)}
                    placeholder={"\u30E9\u30D9\u30EB"}
                    className="w-32 border border-slate-200 rounded px-2 py-0.5 text-sm"
                  />
                  <input
                    value={node.sublabel}
                    onChange={(e) => updateNode(i, "sublabel", e.target.value)}
                    placeholder={"\u30B5\u30D6\u30E9\u30D9\u30EB"}
                    className="flex-1 border border-slate-200 rounded px-2 py-0.5 text-sm"
                  />
                  <select
                    value={`${node.color}|${node.borderColor}`}
                    onChange={(e) => {
                      const [fill, stroke] = e.target.value.split("|");
                      const arr = [...nodes];
                      arr[i] = { ...arr[i], color: fill, borderColor: stroke };
                      setNodes(arr);
                    }}
                    className="w-24 border border-slate-200 rounded px-1 py-0.5 text-xs"
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.fill} value={`${c.fill}|${c.stroke}`}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  {regionLabel && (
                    <span className="text-xs text-blue-500 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                      {regionLabel}
                    </span>
                  )}
                  <button onClick={() => removeNode(i)} className="text-red-400 hover:text-red-600 text-sm shrink-0">
                    {"\u2715"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Edge management */}
      {nodes.length >= 2 && (
        <div>
          <label className="block text-xs text-slate-500 mb-2 font-medium">{"\u63A5\u7D9A\uFF08\u77E2\u5370\uFF09"}</label>
          <div className="space-y-1 mb-2">
            {edges.map((e, i) => {
              const fromNode = nodes.find((n) => n.id === e.from);
              const toNode = nodes.find((n) => n.id === e.to);
              return (
                <div key={i} className="flex items-center gap-2 text-sm bg-slate-50 rounded px-3 py-1.5">
                  <span className="font-medium">{fromNode?.icon} {fromNode?.label || e.from}</span>
                  <span className={e.dashed ? "text-slate-300" : "text-slate-500"}>
                    {e.dashed ? "- - ->" : "\u2192"}
                  </span>
                  <span className="font-medium">{toNode?.icon} {toNode?.label || e.to}</span>
                  <button
                    onClick={() => toggleEdgeDashed(i)}
                    className={`ml-auto text-xs px-2 py-0.5 rounded border ${
                      e.dashed
                        ? "border-orange-300 text-orange-600 bg-orange-50"
                        : "border-slate-200 text-slate-500 bg-white"
                    }`}
                    title={e.dashed ? "\u5B9F\u7DDA\u306B\u5207\u66FF" : "\u70B9\u7DDA\u306B\u5207\u66FF"}
                  >
                    {e.dashed ? "\u70B9\u7DDA" : "\u5B9F\u7DDA"}
                  </button>
                  <button onClick={() => removeEdge(i)} className="text-red-400 hover:text-red-600 text-xs">
                    {"\u2715"}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <select
              value={edgeFrom}
              onChange={(e) => setEdgeFrom(e.target.value)}
              className="border border-slate-200 rounded px-2 py-1 text-sm"
            >
              <option value="">From...</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.icon} {n.label} ({n.id})
                </option>
              ))}
            </select>
            <span className="text-slate-400">{"\u2192"}</span>
            <select
              value={edgeTo}
              onChange={(e) => setEdgeTo(e.target.value)}
              className="border border-slate-200 rounded px-2 py-1 text-sm"
            >
              <option value="">To...</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.icon} {n.label} ({n.id})
                </option>
              ))}
            </select>
            <button
              onClick={addEdge}
              disabled={!edgeFrom || !edgeTo || edgeFrom === edgeTo}
              className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-30"
            >
              + {"\u63A5\u7D9A\u8FFD\u52A0"}
            </button>
          </div>
        </div>
      )}

      {/* Raw code toggle */}
      <div>
        <button
          onClick={() => setShowRaw(!showRaw)}
          className="text-xs text-slate-400 hover:text-slate-600 underline"
        >
          {showRaw ? "\u30B3\u30FC\u30C9\u3092\u975E\u8868\u793A" : "Mermaid\u30B3\u30FC\u30C9\u3092\u76F4\u63A5\u7DE8\u96C6"}
        </button>
        {showRaw && (
          <textarea
            value={mermaid}
            onChange={(e) => onChange(e.target.value)}
            rows={12}
            className="w-full font-mono text-xs border border-slate-300 rounded px-3 py-2 mt-2"
          />
        )}
      </div>
    </div>
  );
}
