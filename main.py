# Kruskal with union-find (path halving + union by rank);
# edges sorted by weight via strided slices of the flat int list.
from glob import glob
f=glob('/input/*')[0]
d=list(map(int,open(f,'rb').read().split()))
n,m=d[0],d[1]
e=sorted(zip(d[4::3],d[2::3],d[3::3]))
p=list(range(n));r=[0]*n
def find(x):
 while p[x]!=x:
  p[x]=p[p[x]];x=p[x]
 return x
tot=0;used=0
for w,u,v in e:
 if u==v:continue
 a,b=find(u),find(v)
 if a!=b:
  if r[a]<r[b]:a,b=b,a
  p[b]=a
  if r[a]==r[b]:r[a]+=1
  tot+=w;used+=1
  if used==n-1:break
open('/output/'+f.split('/')[-1][:-2]+'out','w').write(str(tot if used==n-1 else -1))
