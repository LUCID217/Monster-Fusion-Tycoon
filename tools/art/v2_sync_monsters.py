"""Refresh configs/mft_style_v2_monsters.json from brief 009's checklist.

Re-reads every `- [ ] **N. `code`** Title` item and its `Prompt:` / `Reference:` lines, and
updates title, subject, brief_prompt and brief_reference for each code. The subject is the
brief prompt with its trailing colour clause ("; Ember colours #... as main colour, ...")
removed, because v2 adds its own colour wording per element.

  python tools/art/v2_sync_monsters.py
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BRIEF = os.path.join(ROOT, '_briefs', '009-creature-redesign.md')
MONS = os.path.join(ROOT, 'configs', 'mft_style_v2_monsters.json')

ITEM = re.compile(r'^- \[[ x]\] \*\*(\d+)\. `([a-z_]+)`\*\* (.+)$')


def parse():
    items, cur = {}, None
    for line in open(BRIEF, encoding='utf8'):
        line = line.rstrip('\n')
        m = ITEM.match(line)
        if m:
            cur = {'n': int(m.group(1)), 'title': m.group(3).strip()}
            items[m.group(2)] = cur
        elif cur and line.strip().startswith('- Prompt:'):
            cur['brief_prompt'] = line.split('- Prompt:', 1)[1].strip()
        elif cur and line.strip().startswith('- Reference:'):
            cur['brief_reference'] = line.split('- Reference:', 1)[1].strip()
    return items


def main():
    data = json.load(open(MONS, encoding='utf8'))
    mons, items, changed = data['monsters'], parse(), 0
    missing = sorted(set(mons) ^ set(items))
    if missing:
        sys.exit(f'Brief and monsters file disagree on codes: {missing}')
    for code, it in items.items():
        subject = re.split(r';\s*\w+ colours\b', it['brief_prompt'])[0].strip()
        new = {'title': it['title'], 'subject': subject,
               'brief_prompt': it['brief_prompt'], 'brief_reference': it.get('brief_reference', '')}
        if any(mons[code].get(k) != v for k, v in new.items()):
            mons[code].update(new)
            changed += 1
    with open(MONS, 'w', encoding='utf8') as f:
        json.dump(data, f, indent=1)
        f.write('\n')
    print(f'{changed} of {len(mons)} monsters updated')


if __name__ == '__main__':
    main()
