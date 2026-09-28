#!/usr/bin/env python3
"""Prepare a non-destructive 21rv image review set.

The tool never removes watermarks/copyright marks. It selects up to five exterior
candidates from each model (poster + gallery), copies all remaining images into
an interior/detail pool, and writes a manifest for human review. White-background
replacement must be performed only on authorized images and is intentionally a
separate review step.
"""
import argparse, json, shutil
from pathlib import Path

def main():
    p=argparse.ArgumentParser(); p.add_argument('--manifest',required=True); p.add_argument('--source-root',required=True); p.add_argument('--out',required=True); args=p.parse_args()
    root=Path(args.source_root); out=Path(args.out); out.mkdir(parents=True,exist_ok=True)
    groups={}
    for line in Path(args.manifest).read_text(encoding='utf-8').splitlines():
        if not line.strip(): continue
        row=json.loads(line); src=root / row['path'];
        if src.exists(): groups.setdefault(str(row['id']),[]).append((row,src))
    report=[]
    for vid,items in groups.items():
        items.sort(key=lambda x:(x[0].get('slot')!='poster', int(x[0].get('seq',0))))
        exterior=[x for x in items if x[0].get('slot') in ('poster','gallery')][:5]
        detail=[x for x in items if x not in exterior]
        for label,chosen in [('exterior',exterior),('detail',detail)]:
            target=out/vid/label; target.mkdir(parents=True,exist_ok=True)
            for row,src in chosen: shutil.copy2(src,target/src.name)
        report.append({'vehicleId':vid,'exteriorCandidates':len(exterior),'detailImages':len(detail),'whiteBackgroundReviewRequired':True,'watermarkRemoval':'prohibited'})
    (out/'review-manifest.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'vehicles':len(report),'output':str(out)},ensure_ascii=False))
if __name__=='__main__': main()
