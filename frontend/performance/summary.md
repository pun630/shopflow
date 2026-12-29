# ShopFlow — รายงานตรวจรับก่อน Deploy

## เงื่อนไขทดสอบ

- เทียบ production build ของ commit `99e06fd` กับ build ล่าสุด
- 4G จำลองที่ latency 150 ms และ 200 KB/s มือถือ 390×844 DPR 2 และคอม 1440×900 DPR 1
- ทดสอบ `/`, `/shop`, `/new`, `/popular` อย่างละ 3 รอบต่ออุปกรณ์และสถานะ cache
- เก็บภาพและค่าแรกที่ 2,500 ms โดย API หลักและ API ขายดีหน่วง 15,000 ms แล้วรอจนทั้ง API และ UI อัปเดตเสร็จ
- Warm เตรียมแค็ตตาล็อกและรูป 20/20 ใบทั้ง viewport มือถือและคอมบนเครือข่ายไม่จำกัด จากนั้นวัดบน 4G เหมือนชุด cold

ตัวเลขในตารางเป็นค่ากลาง 3 รอบ หน่วยเป็น ms ค่า `—` หมายถึงรุ่นก่อนยังไม่มีการ์ดสินค้าและไม่มีเวลารูปสินค้าแรกให้วัด ค่า LCP ก่อนแก้แสดงตัวเลขที่ observer อ่านได้ ณ จุดเก็บ 2.5 วินาที

| หน้า | อุปกรณ์ | ก่อน cold LCP | ก่อน warm LCP | หลัง cold รูปแรก / LCP | หลัง warm รูปแรก / LCP | รูปที่อยู่ในจอหลังแก้ |
|---|---|---:|---:|---:|---:|---:|
| `/` | มือถือ | 732 | 392 | 832 / 2388 | 330 / 388 | 2/2, 3/3 รอบ |
| `/` | คอม | 764 | 384 | 776 / 2068 | 322 / 532 | 6/6, 3/3 รอบ |
| `/shop` | มือถือ | 736 | 968 | 863 / 2124 | 322 / 364 | 6/6, 3/3 รอบ |
| `/shop` | คอม | 2488 | 824 | 733 / 1052 | 330 / 512 | 18/18, 3/3 รอบ |
| `/new` | มือถือ | 2648 | 972 | 1754 / 1764 | 336 / 348 | 6/6, 3/3 รอบ |
| `/new` | คอม | 740 | 816 | 733 / 1160 | 336 / 512 | 10/10, 3/3 รอบ |
| `/popular` | มือถือ | 744 | 972 | 866 / 884 | 331 / 348 | 5/5, 3/3 รอบ |
| `/popular` | คอม | 756 | 844 | 729 / 764 | 339 / 364 | 5/5, 3/3 รอบ |

ค่ารูปแรกและ LCP แยกกัน ตารางก่อนแก้มีเฉพาะ LCP เพราะหน้าเดิมไม่มีรูปสินค้าใน HTML ก่อน API ตอบกลับ

## ผลตรวจ

- Baseline cold ที่วัดตรง 2,500 ms มี 24/24 รอบที่ไม่มีการ์ดหรือรูปสินค้า
- Baseline warm อุ่นรูปครบ 20/20 ใบทั้งสองอุปกรณ์ แต่ local catalog cache ไม่มี (`localCatalogCached: false`) จึงยังมี 24/24 รอบที่ไม่มีการ์ดหรือรูปสินค้า ณ 2,500 ms
- Baseline cold มี LCP ที่ observer อ่านได้สูงสุด 2,660 ms และ CLS สูงสุด 0.175058 ณ จุดเก็บ ก่อนพุ่งได้ถึง 0.826837 หลัง API แสดงสินค้า Baseline warm มี CLS สูงสุด 0.001555 ณ จุดเก็บ และ 0.685709 หลัง API แสดงสินค้า
- Build ล่าสุดแสดงสินค้าจาก snapshot ใน HTML ก่อน JavaScript เปิดทำงาน โหลดรูปที่อยู่ในจอครบ 24/24 รอบ cold และ 24/24 รอบ warm
- LCP สูงสุดของรุ่นล่าสุดคือ 2,452 ms ใน cold และ 780 ms ใน warm ค่า CLS สูงสุด ณ 2,500 ms คือ 0.000821 cold และ 0.000716 warm ค่า CLS สูงสุดหลังข้อมูลสดอัปเดตคือ 0.060989 cold และ 0.000716 warm
- API ที่วัดจริงบน 4G สำเร็จครบ 48/48 ต่อชุด cold และ 48/48 ต่อชุด warm ใช้เวลา 15,000–15,005 ms ทุกคำขอสาธารณะไม่มี Authorization และไม่มีคำขอถูกยกเลิก UI ใช้เวลาไม่เกิน 103 ms หลัง API ตอบใน cold และ 106 ms ใน warm
- HTML audit ผ่านทั้ง 4 หน้า ทุกการ์ดมีชื่อ ราคา URL รูป และ responsive image source ก่อน JavaScript preload เฉพาะแถวแรก 2 ภาพบนมือถือ 3 ภาพบนแท็บเล็ต และสูงสุด 6 ภาพบนคอม
- ตรวจ viewport 11 ขนาดตั้งแต่ 320 ถึง 1440 px ผ่านทั้งหมด Home มองเห็นได้ หน้าไม่ล้นแนวนอน preload และขนาดรูปตรงกับจุดเปลี่ยนกริดที่ 565 และ 980 px
- Scroll sweep ของ `/shop` โหลดรูปนอกจอครบ 20/20 ใบหลังเลื่อนถึงรูปเหล่านั้น
- Frontend production build ผ่าน Backend ผ่าน 8 tests Browser flow ผ่าน 9 กรณี รวมช้า 15 วินาที, 503/retry, empty catalog, ราคาเปลี่ยน, stock, staff scope และ logout race
- เชื่อม production frontend ในเครื่องกับ Django local จริงผ่าน API 200 ทั้งสองรายการ มี 20 สินค้าต่อรายการ เพิ่มสินค้าในตะกร้าได้ และยอดรวมแสดง `$48.00` ไม่มีการสร้าง order
- Hero JPEG 636,924 bytes ถูกเลือกเป็น WebP 128,932 bytes บน viewport ที่ทดสอบ ลด 79.8%

## สถานะ Deploy

รีเฟรช snapshot จาก Production API อีกครั้ง วันที่ `2026-12-29T06:22:45.525Z` แล้วตรวจเทียบ GET จริง: สินค้า 20/20 รายการและรายการขายดี 20/20 รายการตรงกัน (ชื่อ หมวด ราคา สต็อก สถานะ และวันที่สร้าง) ไม่มีความต่างในฟิลด์สินค้าหลัก; `sales_count` ของสินค้าทั่วไปถูกเติมจาก endpoint ขายดีตามการออกแบบ Build หลังรีเฟรชผ่าน และ Backend ผ่าน 8 tests

สถานะในรอบตรวจเดิมก่อน Deploy: build พร้อมแต่ยังไม่มีการ Deploy หรือ Push และไม่มี order จริง. ข้อความนี้เป็นประวัติของรอบนั้น; สถานะล่าสุดอยู่ในหัวข้อ “ผล Production หลัง Deploy” ด้านล่าง

ข้อจำกัดในรอบตรวจเดิม: local build ใช้ API `http://localhost:8000/api` และยังไม่ได้ตรวจ environment ของ Vercel. ในรอบล่าสุด Network requests จาก Production ไป `https://shopflow-api-15fd.onrender.com/api` ตามที่ระบุไว้ด้านล่าง

## ไฟล์หลักฐาน

- `storefront-before.json` เป็นรอบเก่าที่รอ 2,700 ms ใช้ดูอาการเดิมเท่านั้น การเทียบตรง 2,500 ms ใช้ `storefront-before-cold-2500.json` และ `storefront-before-warm-2500.json`
- `storefront-after-cold-final.json` และ `storefront-after-warm-final.json` เก็บค่ารายรอบ คำขอ API และข้อมูลหลัง UI อัปเดต
- `static-html-audit.json`, `storefront-flows.json`, `lazy-scroll-final.json`, `local-backend-smoke.json` เก็บผลตรวจ HTML, browser flow, รูป lazy load และ Django local
- `screenshots/storefront-mobile-home.png` และ `screenshots/storefront-desktop-home.png` แสดงหน้า Home และเมนู

ทำซ้ำการรีเฟรช snapshot ด้วย `npm run snapshot:catalog` ใน `frontend/` โดยตั้ง `NEXT_PUBLIC_API_URL` ให้ชี้ API ที่ต้องการอ่าน แล้วรัน `npm run build`

## ผล Production หลัง Deploy — 29 ธันวาคม 2026

**Production source commit `0a9ad54` Deploy ผ่านที่ `https://shopflow-silk.vercel.app`.** ตารางก่อนหน้าด้านบนเป็นผล baseline/local production-build artifact ตามที่ระบุ ไม่ใช่ค่าจาก Production URL. ผลด้านล่างเป็นการวัด Production URL จริงด้วย Chrome/CDP บน 4G จำลองที่ latency 150 ms, download 200,000 B/s และ upload 93,750 B/s.

| Cache mode | รอบ | LCP median / max | รูปสินค้าแรก median / max | รูปที่อยู่ในจอครบ | CLS max หลัง API |
|---|---:|---:|---:|---:|---:|
| Cold browser cache | 24 | 1,156 / 2,148 ms | 939 / 1,730 ms | 24/24 | 0.085839 |
| Warm browser cache | 24 | 376 / 540 ms | 341 / 472 ms | 24/24 | 0.085461 |
| Incognito cold | 24 | 1,024 / 2,008 ms | 862 / 1,389 ms | 24/24 | 0.085839 |
| API delay 15 s | 24 | 1,316 / 2,100 ms | 1,001 / 1,639 ms | 24/24 | 0.085839 |
| API delay 60 s | 24 | 1,264 / 1,780 ms | 1,060 / 1,428 ms | 24/24 | 0.000821 |

จุดเก็บ 2,500 ms ใช้ `performance.timeOrigin` จาก navigation จริง และบันทึกอยู่ในช่วง 2,499.7–2,504.6 ms ในเมทริกซ์หลัก. Warm cache ยืนยันจาก CDP `requestServedFromCache` 705 ครั้ง และ prewarm รูปได้ 246/246. ใน API-delay 15 s UI stable median/max 18,908/19,858 ms; ใน API-delay 60 s 63,883/64,743 ms หลังปล่อย GET ไปยัง Render. ไม่มีการเขียนข้อมูล Production.

Production snapshot ตรวจเทียบกับ API สด: main 20/20 และ popular 20/20 ตรงกัน. Django test database ผ่าน 8/8 tests, Local Mock flow ผ่าน 9 กรณีรวม duplicate checkout click, price race, staff scope, logout race และ 503/retry. Production cart smoke ใช้ GET เท่านั้นและไม่สร้าง order. Production checkout จริงยัง NOT TESTED ตามข้อห้ามสร้างออเดอร์.

หลักฐานรอบล่าสุดอยู่ใน `production-final-cold.json`, `production-final-warm.json`, `production-final-incognito.json`, `production-final-delay15-*.json`, `production-final-delay60-*.json`, `production-cart-smoke.json` และ `storefront-flows.json`; ภาพคือ `screenshots/production-cold-mobile.png` และ `screenshots/production-cold-desktop.png`. รายงานฉบับเต็ม: `docs/PRODUCTION_ACCEPTANCE_REPORT.md`.
