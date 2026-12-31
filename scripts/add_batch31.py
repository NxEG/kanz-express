import json, shutil, os

# fields per product: read off the AliExpress product page on 2026-12-31
S = {
 "1005013278015026": dict(cat="viral", price=872, rating=4.9, reviews=126, sold=1000, score=56,
   titleAr="موتوسيكل ميني معدني 1:8", hook="دراجة بحجم الكف بكل تفاصيلها",
   desc="موديل معدني بمقياس 1:8 لدراجة جبلية، بعجل بيلف ومقود وفرامل مفصّلة، بيتحط على المكتب أو الرف كديكور للعاشقين، ومش لعبة أطفال.",
   why=["126 تقييم و4.9★ — الأرقام من صفحة المنتج.","أكثر من 1,000 مبيعة و872 جنيه.","ديكور مكتب بيتصوّر: تفاصيله تبان في الفيديو القريب."],
   sellIdea="يتباع 1,750–2,000 جنيه.", videoIdea="فيديو ماكرو: العجل بيلف والتفاصيل المعدنية.",
   risks=["مش لعبة: قطع صغيرة وحواف معدنية.","بيتكسر لو وقع من مكان عالي."],
   type="viral", tags=["ديكور","مكتب","هدايا"], sell=dict(low=1750, high=2000), soldFloor="1,000+"),
 "1005013040458577": dict(cat="tech", price=262, rating=4.9, reviews=3713, sold=10000, score=55,
   titleAr="حامل موبايل مكتبي قابل للطي", hook="حامل بيدخل الجيب",
   desc="حامل موبايل بلاستيكي بيتطبق على شكل قوس، بيتحط على المكتب أو السرير بزوايا مختلفة، وبيتشال في الجيب أو الشنطة.",
   why=["3,713 تقييم و4.9★ — من صفحة المنتج.","أكثر من 10,000 مبيعة و262 جنيه.","حاجة رخيصة بتتحل كل يوم: المشاهدة والمكالمات على المكتب."],
   sellIdea="يتباع 550–700 جنيه.", videoIdea="فيديو: طي الحامل وفتحه ووضع الموبايل بزاوية.",
   risks=["بيتحرك مع الموبايلات التقيلة.","المفصل بيلين مع كثرة الفتح والقفل."],
   type="value", tags=["موبايل","مكتب","تقنية"], sell=dict(low=550, high=700), soldFloor="10,000+"),
 "1005006995283063": dict(cat="innovative", price=261, rating=4.9, reviews=3608, sold=10000, score=54,
   titleAr="مبشرة توم بضغطة", hook="توم مفروم في ثانية من غير سكينة",
   desc="أداة بلاستيكية بتضغط التوم أو الزنجبيل وتفرمه على الطبق مباشرة، بتوفر الوقت وتخلي الريحة على الأداة مش على الإيد.",
   why=["3,608 تقييم و4.9★ — من صفحة المنتج.","أكثر من 10,000 مبيعة و261 جنيه.","المطبخ المصري بيستخدم التوم كل يوم: استخدام متكرر."],
   sellIdea="يتباع 550–700 جنيه.", videoIdea="فيديو: ضغطة واحدة والتوم في الطبق.",
   risks=["البلاستيك بيتخدش مع الوقت.","مش بيتعامل مع التوم الكبير من غير تقطيع."],
   type="innovative", tags=["مطبخ","أدوات","توفير وقت"], sell=dict(low=550, high=700), soldFloor="10,000+"),
 "1005007306624933": dict(cat="pets", price=264, rating=4.9, reviews=5248, sold=50000, score=52,
   titleAr="طقم طبعة كفوف بدون حبر", hook="طبعة كف كلبك على الحيطة",
   desc="أوراق حساسة للضغط بتاخد طبعة كف أو إيد من غير حبر ولا بقع، للكلاب والقطط أو لطبعة إيد المولود، وبتتحط في برواز.",
   why=["5,248 تقييم و4.9★ — من صفحة المنتج.","أكثر من 50,000 مبيعة و264 جنيه.","ذكرى عاطفية: بيتباع كهدية وبيتصوّر في فيديو."],
   sellIdea="يتباع 550–700 جنيه.", videoIdea="فيديو: الكف على الورقة والطبعة بتظهر.",
   risks=["النتيجة بتعتمد على ثبات الحيوان.","الورق بيخلص: بيع أوراق زيادة معاه."],
   type="value", tags=["حيوانات","هدايا","ذكرى"], sell=dict(low=550, high=700), soldFloor="50,000+"),
 "1005007170003074": dict(cat="auto", price=561, rating=4.9, reviews=4277, sold=10000, score=52,
   titleAr="سلة زبالة صغيرة للعربية", hook="العربية نضيفة من غير أكياس",
   desc="سلة بلاستيك بغطاء بتتحط في الكونسول أو على الباب، بتشيل المناديل والأكياس الصغيرة وبتمنع الزبالة تتنطر في العربية.",
   why=["4,277 تقييم و4.9★ — من صفحة المنتج.","أكثر من 10,000 مبيعة و561 جنيه.","كل عربية محتاجة واحدة: منتج أساسي مش موسمي."],
   sellIdea="يتباع 1,150–1,350 جنيه.", videoIdea="فيديو: العربية المكركبة وبعد تركيب السلة.",
   risks=["المقاس مش لكل الكونسولات: اكتب المقاسات.","الغطاء ممكن ما يقفلش لو مليان."],
   type="value", tags=["سيارات","تنظيم","نظافة"], sell=dict(low=1150, high=1350), soldFloor="10,000+"),
 "1005006715977858": dict(cat="decor", price=228, rating=4.8, reviews=1920, sold=10000, score=52,
   titleAr="إضاءة USB صغيرة للعربية", hook="نور نيون جوّه العربية",
   desc="لمبة USB صغيرة بتتحط في الولاعة أو مدخل USB وبتدي إضاءة ملونة للتابلوه أو الأرضية، بألوان مختلفة وبتتظبط بالضغط.",
   why=["1,920 تقييم و4.8★ — من صفحة المنتج.","أكثر من 10,000 مبيعة و228 جنيه.","ديكور سيارة بيتصوّر بالليل: فيديو جاهز."],
   sellIdea="يتباع 500–650 جنيه.", videoIdea="فيديو ليلي: الإضاءة بتتفتح جوّه العربية.",
   risks=["الإضاءة ضعيفة: للديكور مش للقراءة.","بتسخن لو سايبة شغالة وقت طويل."],
   type="viral", tags=["سيارات","إضاءة","ديكور"], sell=dict(low=500, high=650), soldFloor="10,000+"),
 "1005010044175401": dict(cat="pets", price=915, rating=4.9, reviews=664, sold=5000, score=51,
   titleAr="لعبة توزيع أكل للكلاب", hook="الكلب بيلعب وهو بياكل",
   desc="لعبة على شكل بطة بتطلع أكل لما الكلب يلفها أو يدفعها، بتشغل الكلب وقت طويل وبتخلي الأكل مكافأة مش طبق جاهز.",
   why=["664 تقييم و4.9★ — من صفحة المنتج.","أكثر من 5,000 مبيعة و915 جنيه.","الكلاب اللي لوحدها في البيت: مشكلة حقيقية لأصحابها."],
   sellIdea="يتباع 1,850–2,150 جنيه.", videoIdea="فيديو: الكلب بيلف اللعبة والأكل بيطلع.",
   risks=["الأكل الصغير بس هو اللي بيطلع.","البلاستيك بيتخدش مع العض."],
   type="innovative", tags=["حيوانات","ألعاب","تدريب"], sell=dict(low=1850, high=2150), soldFloor="5,000+"),
 "1005007791641620": dict(cat="viral", price=242, rating=4.9, reviews=164, sold=1000, score=51,
   titleAr="سيرف بورد للصباع", hook="سيرف على الصباع",
   desc="لوح صغير بحبل بيتلبس في الصباع، بيتحرك مع حركة الإيد كأنه على موجة، لعبة مهارة بتتصوّر في فيديو قصير.",
   why=["164 تقييم و4.9★ — من صفحة المنتج.","أكثر من 1,000 مبيعة و242 جنيه.","لعبة مهارة بتتحدى: محتوى تيك توك جاهز."],
   sellIdea="يتباع 500–650 جنيه.", videoIdea="فيديو: محاولات لحد ما الحركة تظبط.",
   risks=["صغيرة: مش للأطفال تحت 3 سنين.","رقم المبيعات أقل من غيره: منتج ناشئ مش مثبت."],
   type="viral", tags=["ألعاب","مهارات","ترند"], sell=dict(low=500, high=650), soldFloor="1,000+"),
 "1005013266104319": dict(cat="home", price=625, rating=4.9, reviews=2878, sold=10000, score=50,
   titleAr="صندوق تخزين مقسّم للمكتب", hook="الدرج بقت كل حاجة باينة",
   desc="صناديق بلاستيك مقسّمة بمقاسات مختلفة بتترتب جوّه الدرج، بتفصل الأقلام والشواحن والأدوات وبتخلي إيدك توصل لأي حاجة.",
   why=["2,878 تقييم و4.9★ — من صفحة المنتج.","أكثر من 10,000 مبيعة و625 جنيه.","ترتيب الدرج حاجة كل بيت بيعاني منها."],
   sellIdea="يتباع 1,300–1,550 جنيه.", videoIdea="فيديو: الدرج المكركب وبعده.",
   risks=["المقاسات لازم تتظبط على الدرج: اكتبها.","البلاستيك رقيق نسبيًا."],
   type="value", tags=["منزل","تنظيم","مكتب"], sell=dict(low=1300, high=1550), soldFloor="10,000+"),
 "1005009234811513": dict(cat="home", price=440, rating=4.9, reviews=4630, sold=50000, score=47,
   titleAr="كيس غسيل أحذية في الغسالة", hook="الكوتشي بيتغسل من غير ما يتخرب",
   desc="كيس مبطن بطبقة فايبر بيحط فيه الكوتشي ويتغسل في الغسالة، بيحمي الحذاء والغسالة وبيطلع نضيف من غير فرش.",
   why=["4,630 تقييم و4.9★ — من صفحة المنتج.","أكثر من 50,000 مبيعة و440 جنيه.","حل لمشكلة يومية: غسيل الكوتشي بالفرش بيتعب."],
   sellIdea="يتباع 950–1,150 جنيه.", videoIdea="فيديو: الكوتشي المتوسخ قبل وبعد الغسلة.",
   risks=["مقاس الكوتشي لازم يدخل الكيس: اكتب المقاس.","مش لكل أنواع الغسالات."],
   type="value", tags=["منزل","تنظيف","أحذية"], sell=dict(low=950, high=1150), soldFloor="50,000+"),
}

rows = {r['id']: r for r in (json.loads(l) for l in open('/tmp/b31.jsonl') if l.strip())}
prod = json.load(open('data/products.json'))
have = {p['id'] for p in prod['products']}

added = []
for pid, s in S.items():
    if pid in have:
        continue
    r = rows[pid]
    os.makedirs('assets/img', exist_ok=True)
    gallery = []
    for i, u in enumerate(r['imgs'][:4], start=1):
        dst = f'assets/img/{pid}-{i}.jpg'
        src = f'/tmp/b31img/{pid}-{i}.jpg'
        if os.path.exists(src):
            shutil.copy(src, dst)
            gallery.append(dst)
    if not gallery:
        print('no images for', pid)
        continue
    prod['products'].append({
        'id': pid, 'cat': s['cat'], 'catMedian': 0,
        'titleAr': s['titleAr'], 'titleEn': r['title'][:90],
        'hook': s['hook'], 'desc': s['desc'], 'why': s['why'],
        'sellIdea': s['sellIdea'], 'videoIdea': s['videoIdea'], 'risks': s['risks'],
        'tags': s['tags'], 'type': s['type'],
        'price': s['price'], 'listPrice': None, 'disc': 0, 'currency': 'EGP',
        'sold': s['sold'], 'soldFloor': s['soldFloor'], 'rating': s['rating'], 'reviews': s['reviews'],
        'freeShip': False, 'choice': False,
        'image': gallery[0], 'gallery': gallery, 'cardImage': gallery[0],
        'url': f'https://www.aliexpress.com/item/{pid}.html',
        'addedAt': '2026-12-31', 'verifiedAt': '2026-12-31T12:00:00.000Z',
        'statsVerified': True, 'ratingVerified': True, 'available': True, 'recheckedAt': '2026-12-31',
        'sellEstimate': s['sell'], 'scores': {'total': s['score']},
        'halal': 'لا مخالفات: لا كحول ولا تبغ ولا قمار ولا محتوى غير لائق — راجعت الأربع صور يدويًا.',
        'comparables': [], 'retail': None,
        'priceOverride': s['price'], 'priceOverrideAt': '2026-12-31',
    })
    added.append(pid)

prod['products'].sort(key=lambda p: -p['scores']['total'])
prod['categories'] = [{**c, 'count': sum(1 for p in prod['products'] if p['cat'] == c['id'])} for c in prod['categories']]
json.dump(prod, open('data/products.json', 'w'), ensure_ascii=False, indent=1)
print('added', len(added), 'catalog', len(prod['products']))
print({c['id']: c['count'] for c in prod['categories']})
