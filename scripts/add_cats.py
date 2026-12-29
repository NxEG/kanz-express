import json

c = json.load(open('data/curation.json'))
ids = {x['id'] for x in c['categories']}
add = [
    {"id": "office", "name": "مكتب ومدرسة", "emoji": "🗂️",
     "desc": "أدوات بتنظّم المكتب وتريّح الشغل والدراسة. جمهورها الموظف والطالب، وقرار الشراء سريع ورخيص."},
    {"id": "care", "name": "عناية شخصية", "emoji": "🧴",
     "desc": "أدوات عناية بالوش والشعر والجسم. سوق كبير في مصر، والطلب بيرتفع قبل المناسبات."},
]
for a in add:
    if a['id'] not in ids:
        c['categories'].append(a)
json.dump(c, open('data/curation.json', 'w'), ensure_ascii=False, indent=1)
print('categories now', [x['id'] for x in c['categories']])
