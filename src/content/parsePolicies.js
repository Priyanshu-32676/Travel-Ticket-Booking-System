// Policy texts are plain files: "# slug | title | summary", "## heading", "- item", and one paragraph per line. A line in `lists` stands for a whole list.
export function parsePolicies(text, lists = {}) {
  const out = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const policy = out.at(-1);
    const section = policy?.sections.at(-1);
    if (line.startsWith('# ')) { const [slug, title, summary] = line.slice(2).split(' | '); out.push({ slug, title, summary, sections: [] }); }
    else if (line.startsWith('## ')) policy.sections.push({ heading: line.slice(3), blocks: [] });
    else if (lists[line]) section.blocks.push({ list: [...lists[line]] });
    else if (line.startsWith('- ')) { const last = section.blocks.at(-1); if (last?.list) last.list.push(line.slice(2)); else section.blocks.push({ list: [line.slice(2)] }); }
    else section.blocks.push({ text: line });
  }
  return out;
}
