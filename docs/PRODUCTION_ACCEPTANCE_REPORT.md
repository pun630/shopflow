# รายงานตรวจรับ ShopFlow Production

วันที่ตรวจ: 29 ธันวาคม 2026 (เวลาไทย)

URL: [https://shopflow-silk.vercel.app](https://shopflow-silk.vercel.app)

API: [https://shopflow-api-15fd.onrender.com/api](https://shopflow-api-15fd.onrender.com/api)

## สรุปการ Deploy

| รายการ | ผลตรวจ |
|---|---|
| GitHub | Push สำเร็จไป `pun630/shopflow`, branch `main` |
| Production source commit | `0a9ad54` — เพิ่ม responsive WebP 256px สำหรับภาพสินค้าบนจอคอม |
| Vercel | สถานะจาก GitHub commit check: `success`, deployment สำเร็จ; [เปิด Deployment](https://vercel.com/py-37ad/shopflow/3ZG1mf842x83xrf5QS5Et3UmZzq2) |
| Render API | `GET /api/products/` และ `/api/products/popular/` ตอบ HTTP 200; API ใช้งานได้ แต่หน้า Render deployment logs ไม่ได้เปิดให้ตรวจใน workspace นี้ |
| Neon | อ่านข้อมูลผ่าน API ได้ตามปกติ ไม่มี migration หรือการเขียนข้อมูลจริง; สถานะใน Neon Console ตรวจโดยตรงไม่ได้ |
| URL เดิม | คงไว้และตอบ HTTP 200 ที่ `/`, `/shop`, `/new`, `/popular` |
| Environment | คำขอที่บันทึกจาก Production ไปยัง `https://shopflow-api-15fd.onrender.com/api`; ไม่พบการเรียก API ไป localhost |
| ค่าใช้จ่าย | ไม่มี dependency, service หรือการเปลี่ยนแพ็กเกจแบบเสียเงินเพิ่ม; ไม่ได้เปิดหน้า Billing ของผู้ให้บริการเพื่อตรวจค่าใช้จ่ายระดับบัญชี |

การทดสอบ Production เป็นการอ่าน API และโหลดหน้าเว็บเท่านั้น ไม่มี POST/PATCH ไปยัง Production ไม่มีออเดอร์จริง และไม่มีการแก้ข้อมูลลูกค้าหรือรีเซ็ตฐานข้อมูล

## ตาราง PASS / FAIL / NOT TESTED

| ข้อ | สถานะ | หลักฐาน / ขอบเขต |
|---|---|---|
| ตรวจโค้ดและ Push ไป branch ถูกต้อง | PASS | `main`, source commit `0a9ad54`; ไม่ได้ stage `.env`, credentials หรือไฟล์ส่วนตัว |
| Vercel Production build/deployment | PASS | GitHub Vercel check ระบุ `Deployment has completed`; `npm run build` ผ่านใน workspace |
| ตรวจ Vercel build log แบบละเอียด | NOT TESTED | สถานะ deployment อ่านได้จาก GitHub check แต่หน้า build log ต้องใช้สิทธิ์ Vercel ที่ไม่มีใน workspace |
| Render API health และข้อมูลสินค้า | PASS | ทั้งสอง GET endpoint HTTP 200, endpoint ละ 20 รายการ, CORS ยอมรับ origin ของ Vercel |
| ยืนยัน Render deployment SHA / logs | NOT TESTED | ไม่มีสิทธิ์หน้า Render dashboard/API token; ไม่อ้าง SHA ที่ตรวจไม่ได้ |
| Neon Console health | NOT TESTED | ตรวจได้ทางอ้อมผ่านคำตอบ API จริงเท่านั้น |
| Snapshot เทียบ Production API | PASS | `catalog-preview.json` เทียบข้อมูลสด: main 20/20 รายการตรงกัน และ popular 20/20 รวม `sales_count` ตรงกัน; ไม่มี mismatch ในชื่อ รายละเอียด หมวด ราคา สต็อก สถานะ วันสร้าง หรืออันดับขายดี |
| Production build และ Static HTML audit | PASS | `npm run build` ผ่าน; ทั้ง 4 route มีชื่อ ราคา URL รูป และ responsive `srcSet` ใน HTML ก่อน JavaScript |
| Cold browser cache, 4 หน้า × มือถือ/คอม × 3 รอบ | PASS | 24/24 รอบ LCP และรูปแรกภายใน 2.5 วินาที รูปที่อยู่ในจอครบ 24/24 |
| Warm browser cache, 4 หน้า × มือถือ/คอม × 3 รอบ | PASS | 24/24; CDP ยืนยัน `requestServedFromCache` 705 ครั้ง และ warmup รูป 246/246 |
| Incognito, 4 หน้า × มือถือ/คอม × 3 รอบ | PASS | 24/24; Chrome เปิด Incognito และล้างข้อมูลเว็บไซต์ก่อนรอบ |
| Backend API delay 15 วินาที Production | PASS | 24/24; API สอง endpoint กลับมาครบหลังปล่อยคำขอ รูปที่เห็นครบและ UI แสดง snapshot ระหว่างรอ |
| Backend API delay 60 วินาที Production | PASS | 24/24; ไม่มีหน้าว่างหรือ Loading ค้าง, API กลับมาครบ และ UI อัปเดตภายหลัง |
| Home / โลโก้ / เมนู | PASS | Home อยู่ก่อน Shop; กด Home จาก Shop, New, Popular, About ได้ และโลโก้กลับ Home ได้ |
| ความกว้างหน้าจอที่ระบุ | PASS | 320, 390, 565, 566, 768, 980, 981, 1440 px: ไม่มี horizontal overflow หรือ nav overlap และ Home มองเห็น |
| ตะกร้าบน Production | PASS | เพิ่ม/ลด/ลบสินค้า, ยอดรวม, refresh persistence, Home navigation ผ่าน; ทดสอบด้วย localStorage และ GET เท่านั้น |
| Login / logout / staff / retry / stale cache / checkout guard | PASS (Mock) | Browser flow 9 กรณีบน Local Mock; logout race, 503/retry, stock, inactive product, price race และ double click checkout ผ่าน |
| Backend order validation | PASS (test DB) | Django tests 8/8 ผ่าน; การทดสอบใช้ test database ที่สร้างและลบทิ้ง ไม่แตะ Neon |
| Checkout สร้างออเดอร์จริงบน Production | NOT TESTED | ห้ามสร้างออเดอร์จริงตามเงื่อนไข; ทดสอบ price confirmation และ duplicate-click เฉพาะ Local Mock |
| INP | NOT TESTED | ไม่ได้เก็บ Event Timing API/INP ใน browser runner; เวลา filter และ navigation ใน Mock เป็น interaction timing แยก ไม่ใช่ INP |

## ความเร็ว Production จริง

ทดสอบจาก Production URL ด้วย Chrome headless และจำลอง 4G: latency 150 ms, download 200,000 B/s, upload 93,750 B/s. จุดจับ 2,500 ms อิง `performance.timeOrigin` ของ navigation จริง โดยเมทริกซ์หลักเก็บได้ระหว่าง 2,499.7–2,504.6 ms. ตัวเลขเป็น median/max ของ 3 รอบต่อหน้าและอุปกรณ์

| Cache mode | จำนวนรอบ | LCP median / max | รูปสินค้าแรก median / max | รูปที่อยู่ในจอครบ | CLS สูงสุดหลัง API |
|---|---:|---:|---:|---:|---:|
| Cold browser cache | 24 | 1,156 / 2,148 ms | 939 / 1,730 ms | 24/24 | 0.085839 |
| Warm browser cache | 24 | 376 / 540 ms | 341 / 472 ms | 24/24 | 0.085461 |
| Incognito cold | 24 | 1,024 / 2,008 ms | 862 / 1,389 ms | 24/24 | 0.085839 |
| API delay 15 s | 24 | 1,316 / 2,100 ms | 1,001 / 1,639 ms | 24/24 | 0.085839 |
| API delay 60 s | 24 | 1,264 / 1,780 ms | 1,060 / 1,428 ms | 24/24 | 0.000821 |

### Cold และ Warm แยกตามหน้า/อุปกรณ์

| หน้า | อุปกรณ์ | Cold LCP median | Cold รูปแรก median | Cold รูปในจอ | Warm LCP median | Warm รูปแรก median | Warm รูปในจอ |
|---|---|---:|---:|---:|---:|---:|---:|
| `/` | มือถือ | 1,560 ms | 938 ms | 2/2, 3/3 รอบ | 356 ms | 336 ms | 2/2, 3/3 รอบ |
| `/` | คอม | 1,664 ms | 940 ms | 6/6, 3/3 รอบ | 384 ms | 390 ms | 6/6, 3/3 รอบ |
| `/shop` | มือถือ | 1,020 ms | 982 ms | 6/6, 3/3 รอบ | 372 ms | 330 ms | 6/6, 3/3 รอบ |
| `/shop` | คอม | 1,300 ms | 1,258 ms | 18/18, 3/3 รอบ | 532 ms | 466 ms | 18/18, 3/3 รอบ |
| `/new` | มือถือ | 940 ms | 932 ms | 6/6, 3/3 รอบ | 364 ms | 335 ms | 6/6, 3/3 รอบ |
| `/new` | คอม | 1,012 ms | 976 ms | 10/10, 3/3 รอบ | 468 ms | 389 ms | 10/10, 3/3 รอบ |
| `/popular` | มือถือ | 988 ms | 861 ms | 5/5, 3/3 รอบ | 368 ms | 327 ms | 5/5, 3/3 รอบ |
| `/popular` | คอม | 836 ms | 803 ms | 5/5, 3/3 รอบ | 400 ms | 373 ms | 5/5, 3/3 รอบ |

การจำลอง API หน่วงใช้ CDP หยุด request ของ `/products/` และ `/products/popular/` ก่อนส่งถึง Render 15 หรือ 60 วินาที แล้วปล่อยให้ GET ไปยัง API จริง ไม่มีคำขอเขียนข้อมูล ในกรณี 15 วินาที UI stable median/max อยู่ที่ 18,908/19,858 ms; กรณี 60 วินาทีอยู่ที่ 63,883/64,743 ms. ทั้งสองชุดยังเห็น snapshot และรูปในจอได้ก่อน API กลับมา

Warm cache ใช้ route เดิมโหลด catalog และรูปก่อนเปิด 4G แล้วจับ CDP `Network.requestServedFromCache`; ได้ cache-hit 705 ครั้งจาก response ที่ติดตาม และ warmup รูปครบ 246/246. ตัวเลข cache นี้มาจาก event ของ browser จริง ไม่ได้อนุมานจากเวลาโหลด

### Baseline ก่อนแก้

Baseline ที่มีใน `frontend/performance/summary.md` เป็นผลจาก production-build artifact ของ commit `99e06fd` ที่วัดใน harness ก่อน Deploy รอบนี้ จึงไม่ใช่ตัวเลข Production URL และแยกจากผลสดด้านบนอย่างชัดเจน:

| Baseline | ผลที่บันทึกไว้ |
|---|---|
| Cold | ที่ 2.5 วินาทีไม่มีการ์ด/รูปสินค้า 24/24 รอบ; LCP สูงสุด 2,660 ms; CLS หลัง API สูงสุด 0.826837 |
| Warm | เตรียมไฟล์รูปไว้แล้วแต่ catalog cache ยังไม่มี; ไม่มีการ์ด/รูปสินค้า 24/24 รอบ; CLS หลัง API สูงสุด 0.685709 |
| Final Production | Cold browser cache แสดงสินค้าและรูปครบ 24/24; LCP สูงสุด 2,148 ms; CLS สูงสุด 0.085839 |

## สังเกตการณ์ Edge cache ตอน Deploy

หลัง Deploy ไฟล์ 256px รอบแรกทันที ขณะที่ Vercel edge ยังไม่มีไฟล์รุ่นใหม่ การทดสอบ Shop Desktop ที่ API delay 15 วินาทีหนึ่งรอบโหลดรูปในจอได้ 10/18 ที่ 2.5 วินาที. หลัง edge ได้รับไฟล์ครบ ทดสอบซ้ำ 3/3 ได้ 18/18 (LCP สูงสุด 1,692 ms) และเมทริกซ์ Cold browser cache สุดท้ายผ่าน 24/24. จึงเก็บเหตุการณ์แรกไว้เป็นหลักฐาน ไม่รวมเข้ากับผล Cold browser cache สุดท้าย เพราะสถานะ CDN edge ต่างกัน

## ระบบสินค้า ตะกร้า และคำสั่งซื้อ

- API Production ส่งสินค้า 20 รายการต่อ endpoint และข้อมูลตรงกับ snapshot ที่เก็บไว้ 20/20.
- Production cart smoke ใช้ 16 API requests ซึ่งเป็น GET ทั้งหมด: เพิ่มและลดจำนวน ลบสินค้า ตรวจยอดรวมและรีเฟรชตะกร้า; ไม่มี POST/PATCH และไม่มี order request.
- Local Mock flow ผ่าน 9 กรณี: API/auth ช้า 15 วินาที, catalog กลับมาระหว่าง API ขายดีช้า, 503 แล้ว Try again, empty result, ราคา/สต็อก/สถานะสินค้าสด, Staff scope, logout race และ checkout.
- Mock checkout ปฏิเสธราคาเก่าและขอให้ตรวจยอดใหม่; ระหว่าง POST มี price race แล้วปฏิเสธ; double click ส่ง successful mock order เพียง 1 ครั้งพร้อม `expected_unit_price`. ไม่มีการสร้างออเดอร์จริง.
- Django test database ผ่าน 8/8 tests รวมราคาเปลี่ยน สินค้าปิดขายและสต็อกไม่พอ โดยไม่มีการแก้ไขฐานข้อมูล Production.

## ภาพหน้าจอ Production

- มือถือ 390×844 DPR 2: [production-cold-mobile.png](../frontend/performance/screenshots/production-cold-mobile.png)
- คอม 1440×900 DPR 1: [production-cold-desktop.png](../frontend/performance/screenshots/production-cold-desktop.png)

## หลักฐานและการทำซ้ำ

- เมทริกซ์หลัก: [cold](../frontend/performance/production-final-cold.json), [warm](../frontend/performance/production-final-warm.json), [incognito](../frontend/performance/production-final-incognito.json)
- API delay: [15 วินาที](../frontend/performance/production-final-delay15-root.json), [60 วินาที](../frontend/performance/production-final-delay60-root.json) และไฟล์ `shop`, `new`, `popular` คู่กันในโฟลเดอร์เดียวกัน
- [Production cart smoke](../frontend/performance/production-cart-smoke.json), [Local mock flows](../frontend/performance/storefront-flows.json), [Static HTML audit](../frontend/performance/static-html-audit.json)
- Frontend build: `cd frontend && npm run build`
- อัปเดต snapshot: `cd frontend && npm run snapshot:catalog` โดยตั้ง `NEXT_PUBLIC_API_URL` ให้ชี้ API ที่ต้องอ่าน จากนั้นตรวจ diff ก่อน commit

## ข้อสรุปการรับงาน

Deploy สำเร็จและผ่านเกณฑ์ browse/storefront ทั้งหมดที่วัดได้: Cold/Warm/Incognito และ API delay 15/60 วินาทีผ่าน 120/120 รอบ, LCP ไม่เกิน 2.5 วินาที, CLS ไม่เกิน 0.1, รูปในจอครบ และไม่มี Console Error หรือ network failure ที่ไม่ใช่การยกเลิก request ระหว่างเปลี่ยนหน้า

ลูกค้าสามารถเข้าชมสินค้าและใช้ตะกร้าบนเว็บ Production ได้. **Checkout ที่สร้างออเดอร์จริงยังเป็น NOT TESTED** ตามข้อห้ามสร้างออเดอร์จริง จึงยังไม่อ้างว่าทดสอบการทำธุรกรรม Production ครบวงจร; การตรวจ checkout ที่ทำแล้วใช้ Mock และ Backend test database เท่านั้น
