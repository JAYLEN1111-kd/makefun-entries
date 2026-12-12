import os

LINE = (
    "Error 418: I'm a teapot, and you have now reheated this same "
    "cup of coffee four times; the coffee has filed a restraining order."
)

os.makedirs('/output', exist_ok=True)
with open('/output/entry.txt', 'w') as f:
    f.write(LINE)
print(LINE)
