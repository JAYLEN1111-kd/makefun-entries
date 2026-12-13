f=require('fs');n=f.readdirSync('/input')[0];f.writeFileSync('/output/'+n.slice(0,-2)+'out',(''+f.readFileSync('/input/'+n)).replace(/.*\n/,'').replace(/(.)\1*/g,m=>m.length+m[0]))
