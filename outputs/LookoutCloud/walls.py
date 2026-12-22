# Draws the hosted wallpapers: original gradients in the same colours as HomeReturn's pictures (which are not published).
# Run from this folder after changing a picture: python walls.py
import os
import numpy as np
from PIL import Image
W,H=1920,1080
y,x=np.mgrid[0:H,0:W].astype(float); x/=W; y/=H
rng=np.random.default_rng(7)
os.makedirs('walls',exist_ok=True)
for n in ('Lookout','Moonrise'):
    px=np.asarray(Image.open(f'../HomeReturn/{n}.jpg').convert('RGB').resize((96,54)),float).reshape(-1,3)
    # six main colours by k-means; only these colours are taken from the picture, not its shapes
    c=px[np.argsort(px.sum(1))[np.linspace(0,len(px)-1,6).astype(int)]]
    for _ in range(25):
        k=((px[:,None]-c)**2).sum(2).argmin(1)
        c=np.array([px[k==i].mean(0) if (k==i).any() else c[i] for i in range(6)])
    c=c[np.argsort(c.sum(1))]; vivid=px[np.argsort((px.max(1)-px.min(1)))[-len(px)//12:]].mean(0)
    im=c[1]+(c[0]-c[1])*y[...,None]
    for col,cx,cy,w,h,s in ((c[2],.15,.2,.6,.5,.8),(c[3],.8,.3,.5,.45,.8),(c[4],.6,.75,.45,.3,.7),(vivid,.72,.55,.32,.26,.85),(c[5],.8,.45,.12,.1,.6)):
        g=np.exp(-(((x-cx+.05*np.sin(y*7+cx*9))/w)**2+((y-cy+.06*np.sin(x*6+cy*8))/h)**2)*2.2)*s
        im+=(col-im)*g[...,None]
    im+=rng.normal(0,1.6,(H,W,1)) # grain hides banding
    Image.fromarray(np.clip(im,0,255).astype('uint8')).save(f'walls/{n}.jpg',quality=85)
