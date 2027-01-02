#!/usr/bin/env python3
"""Boss atlas of the portal packages: the live one with the road guest cleared, every other visible pixel identical.
Telegram and the originals in assets/characters stay as they are."""
import io,json,sys
from pathlib import Path
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];GUEST='cappuccina_approved';OUT=ROOT/'assets/portal-art/animation-bosses.webp'
clips=json.loads((ROOT/'src/data/animation-frames.json').read_text());atlas=clips[GUEST]['atlas']
live=np.asarray(Image.open(ROOT/f'public/art/{atlas}.webp').convert('RGBA'));clean=live.copy()
for x,y,w,h in (f['rect'] for f in clips[GUEST]['frames']):clean[y-8:y+h+8,x-8:x+w+8]=0
def check(made):
 assert made.shape==live.shape
 gone=np.zeros(live.shape[:2],bool)
 for x,y,w,h in (f['rect'] for f in clips[GUEST]['frames']):gone[y-8:y+h+8,x-8:x+w+8]=1
 assert not made[...,3][gone].any(),'the guest is still in the atlas'
 rest=~gone;seen=rest&(live[...,3]>0)
 assert np.array_equal(made[...,3][rest],live[...,3][rest]) and np.array_equal(made[seen],live[seen]),'another character changed'
 for name,clip in clips.items():
  if clip['atlas']!=atlas or name==GUEST:continue
  for x,y,w,h in (f['rect'] for f in clip['frames']):assert not gone[y:y+h,x:x+w].any(),name
if '--check' in sys.argv:
 check(np.asarray(Image.open(sys.argv[sys.argv.index('--check')+1]).convert('RGBA')));print('Guest cleared, every other boss frame identical')
else:
 data=io.BytesIO();Image.fromarray(clean).save(data,'WEBP',lossless=True,quality=100,method=6)
 check(np.asarray(Image.open(io.BytesIO(data.getvalue())).convert('RGBA')));OUT.write_bytes(data.getvalue());print(OUT.name,len(data.getvalue()))
