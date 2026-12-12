import os
os.makedirs('/output',exist_ok=True)
open('/output/entry.txt','w').write("Your session has expired. Everything you typed is gone, but don't worry: we kept the one thing you didn't need, the login screen.")
