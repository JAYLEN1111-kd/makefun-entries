# patience sorting, bisect per element
from bisect import*
from glob import*
f=glob('/input/*')[0]
i=iter(map(int,open(f).read().split()))
o=[]
for _ in range(next(i)):
 d=[]
 for x in[next(i)for _ in range(next(i))]:
  p=bisect_left(d,x);d[p:p+1]=[x]
 o+=str(len(d)),
open('/output/'+f.split('/')[-1][:-2]+'out','w').write('\n'.join(o))
