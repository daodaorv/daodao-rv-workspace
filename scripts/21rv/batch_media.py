import argparse, json, shutil, csv, re
import os
from pathlib import Path
from PIL import Image
from ultralytics import YOLO
import cv2,numpy as np


def parse_args():
    project_root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description='根据 21RV 素材清单生成车型审核图片。')
    parser.add_argument('--manifest', type=Path, default=Path(os.environ.get('RV_MEDIA_MANIFEST', project_root / 'artifacts/21rv-brand-import/images_manifest.jsonl')))
    parser.add_argument('--source-root', type=Path, default=Path(os.environ.get('RV_MEDIA_SOURCE_ROOT', project_root / 'artifacts/21rv-brand-import/source')))
    parser.add_argument('--output-root', type=Path, default=Path(os.environ.get('RV_MEDIA_OUTPUT_ROOT', project_root / 'artifacts/21rv-brand-import/review-output')))
    parser.add_argument('--model-path', type=Path, default=Path(os.environ.get('RV_MEDIA_MODEL_PATH', project_root / 'yolo11n-seg.pt')))
    return parser.parse_args()


args = parse_args()
manifest = args.manifest.resolve()
root = args.source_root.resolve()
out = args.output_root.resolve()
model_path = args.model_path.resolve()
for required in (manifest, root, model_path):
    if not required.exists():
        raise FileNotFoundError(f'路径不存在，请通过参数或 RV_MEDIA_* 环境变量提供: {required}')
out.mkdir(parents=True,exist_ok=True)
rows={}
for line in manifest.read_text(encoding='utf8').splitlines():
 if line.strip():
  x=json.loads(line); p=root/x['path'];
  if p.exists(): rows.setdefault(str(x['id']),[]).append(x)
model=YOLO(str(model_path))
summary=[]; csvrows=[]
for idx,(vid,items) in enumerate(rows.items(),1):
 folder=out/f'车型_{vid}'; folder.mkdir(exist_ok=True)
 items.sort(key=lambda x:(x.get('slot')!='poster', int(x.get('seq',999))))
 poster=next((x for x in items if x.get('slot')=='poster'),items[0]); p=root/poster['path']; shutil.copy2(p,folder/'00_main_natural_source.jpg')
 candidates=[x for x in items if x.get('slot')=='gallery'][:18]
 accepted=[]; rejected=[]
 for x in candidates:
  p=root/x['path']; im=cv2.imdecode(np.fromfile(str(p),dtype=np.uint8),1)
  try: r=model(im,conf=.18,verbose=False)[0]
  except Exception: rejected.append((x,'inference')); continue
  masks=[]
  if r.masks is not None:
   for cls,m in zip(r.boxes.cls.cpu().numpy(),r.masks.data.cpu().numpy()):
    if int(cls) in (2,5,7): masks.append(m)
  if not masks: rejected.append((x,'no_vehicle')); continue
  areas=[]
  for m in masks:
   mm=cv2.resize((m>.3).astype(np.uint8),(im.shape[1],im.shape[0]),interpolation=cv2.INTER_NEAREST); areas.append((int(mm.sum()),mm))
  mask=max(areas,key=lambda z:z[0])[1]
  frac=mask.mean();
  if frac<.08 or frac>.92: rejected.append((x,'bad_area')); continue
  yy,xx=np.where(mask>0); 
  if len(xx)==0: continue
  x0,y0,x1,y1=xx.min(),yy.min(),xx.max()+1,yy.max()+1; crop=im[y0:y1,x0:x1]; mm=(mask[y0:y1,x0:x1]*255).astype(np.uint8)
  s=min(1050/crop.shape[1],680/crop.shape[0]); crop=cv2.resize(crop,(int(crop.shape[1]*s),int(crop.shape[0]*s))); mm=cv2.resize(mm,(crop.shape[1],crop.shape[0]),interpolation=cv2.INTER_NEAREST)
  bg=np.full((800,1200,3),255,np.uint8); px=(1200-crop.shape[1])//2; py=(800-crop.shape[0])//2; bg[py:py+crop.shape[0],px:px+crop.shape[1]]=np.where(mm[:,:,None]>0,crop,255)
  fn=f'{len(accepted)+1:02d}_exterior_white.jpg'; cv2.imencode('.jpg',bg,[int(cv2.IMWRITE_JPEG_QUALITY),94])[1].tofile(str(folder/fn)); accepted.append((fn,x))
  if len(accepted)>=5: break
 for n,x in enumerate(accepted): csvrows.append({'车型ID':vid,'素材类型':'外观白底','序号':n+1,'文件':f'车型_{vid}/{x[0]}','来源图片':x[1]['path']})
 detail=[x for x in items if x not in [poster]+[a[1] for a in accepted]][:6]
 for n,x in enumerate(detail,1):
  fn=f'{n+5:02d}_detail.jpg'; shutil.copy2(root/x['path'],folder/fn); csvrows.append({'车型ID':vid,'素材类型':'车内设施','序号':n,'文件':f'车型_{vid}/{fn}','来源图片':x['path']})
 csvrows.append({'车型ID':vid,'素材类型':'自然主图','序号':0,'文件':f'车型_{vid}/00_main_natural_source.jpg','来源图片':poster['path']})
 summary.append({'车型ID':vid,'外观图':len(accepted),'详情图':len(detail),'总图数':1+len(accepted)+len(detail),'淘汰候选':len(rejected)})
 if idx%50==0: print(idx,len(rows))
Path(out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
with open(out/'brand-media-import.csv','w',encoding='utf8-sig',newline='') as f:
 w=csv.DictWriter(f,fieldnames=['车型ID','素材类型','序号','文件','来源图片']); w.writeheader(); w.writerows(csvrows)
try:
 import openpyxl
 wb=openpyxl.Workbook(); ws=wb.active; ws.title='品牌库图片'; ws.append(['车型ID','素材类型','序号','文件','来源图片'])
 for r in csvrows: ws.append([r['车型ID'],r['素材类型'],r['序号'],r['文件'],r['来源图片']])
 wb.save(out/'brand-media-import.xlsx')
except Exception as e: print('xlsx failed',e)
print(json.dumps({'vehicles':len(summary),'rows':len(csvrows),'out':str(out)},ensure_ascii=False))
