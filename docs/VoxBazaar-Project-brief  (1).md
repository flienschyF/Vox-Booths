# VoxBazaar — Project Brief untuk Tim

> **Your Business. Your Booth. Your Marketplace.**
> Dokumen dasar untuk menyamakan pemahaman tim tentang apa itu VoxBazaar, apa yang dibangun, dengan teknologi apa, dan bagaimana cara kerjanya.
> Sumber: dokumen *VoxBazaar Recommendations* (PDF) dan keputusan teknis yang sudah disepakati.

---

## 1. Apa itu VoxBazaar

VoxBazaar adalah **marketplace online untuk maker independen, usaha rumahan, dan brand kecil di Amerika Serikat**. Setiap seller mendapat **booth**, yaitu storefront digital bermerek milik sendiri, sekaligus tampil di marketplace pusat VoxBazaar.

**Pemilik produk:** Voxlumedia (Virginia, AS). VoxBazaar diposisikan sebagai produk jangka panjang yang menghasilkan pendapatan berulang, bukan sekadar website.

### Positioning

> *"The marketplace where small businesses become discoverable, independent, and ready to sell."*

**Bukan "Etsy kedua".** VoxBazaar bersaing di empat hal:
- kesederhanaan,
- harga yang terjangkau,
- identitas seller yang mandiri,
- komunitas dan unsur lokal.

Jumlah produk bukan medan persaingannya.

| Kompetitor | Kekuatan mereka | Peluang VoxBazaar |
|---|---|---|
| Etsy | Traffic dan discovery handmade | Harga lebih sederhana, identitas seller lebih kuat |
| Amazon Handmade | Ekosistem Amazon | Pengalaman yang lebih personal dan berbasis komunitas |
| Facebook Marketplace | Lokal dan praktis | Toko profesional, katalog, checkout yang andal |
| Shopify | Kontrol penuh atas toko | Toko siap pakai dan eksposur marketplace tanpa membangun website |

### Target seller (tahap awal)

- Handmade creators: perhiasan, lilin, keramik, seni.
- Usaha rumahan: kerajinan dan hadiah buatan sendiri.
- Brand independen: pakaian, skincare, produk spesial.
- Produk personalisasi: hadiah custom, undangan, dekorasi.
- Vintage dan koleksi.

**Kategori makanan tidak dibuka di awal**, karena aturan cottage-food berbeda di tiap negara bagian.

### Lima janji kepada seller

1. Open your booth in minutes.
2. No technical skills required.
3. Your own branded storefront.
4. Sell to customers across the United States.
5. Manage products, orders, and payments from one simple dashboard.

---

## 2. Keputusan strategis

| Keputusan | Pilihan | Status |
|---|---|---|
| Model platform | **Hybrid:** booth sendiri + marketplace pusat | Disepakati |
| Wilayah seller | Launch khusus AS, infrastruktur siap ekspansi internasional (mata uang, alamat, zona waktu, pajak tidak di-hardcode) | Rekomendasi, perlu konfirmasi final |
| Platform klien | **Web dulu, lalu app Android dan iOS** | Disepakati |
| Masa depan | Booth bisa memakai domain sendiri (`handmadebyanna.com`), jadi multi-tenant dirancang sejak awal | Arah jangka panjang |

---

## 3. Model bisnis

Model hybrid: gratis untuk mulai, lalu VoxBazaar mendapat bagian saat seller berhasil menjual.

| Paket | Harga | Isi |
|---|---|---|
| Starter Booth | $0 | Storefront dasar, ±10 listing, foto dan video, manajemen order |
| Growth Booth | $9.99/bulan | Listing lebih banyak, kustomisasi toko, analitik, kode diskon |
| Premium Booth | $19.99/bulan | Semua fitur Growth, analitik lanjutan, AI listing, integrasi marketing |
| Platform fee | 3–5% per transaksi sukses | Di luar biaya payment processing |

> Semua harga marketplace adalah **hipotesis** dan harus divalidasi dengan seller saat pilot.

**Program VoxBazaar Founding Makers**, untuk 100 seller pertama di pilot Northern Virginia:
- setup booth gratis,
- 6 bulan fitur Growth,
- fee diskon di masa awal,
- badge Founding Maker,
- bantuan onboarding,
- tampil di posisi unggulan saat launch.

---

## 4. Pengguna dan peran

| Peran | Akses utama |
|---|---|
| **Buyer** | Browse, cart multi-vendor, checkout (termasuk sebagai guest), lacak order, kirim pesan ke maker |
| **Vendor / Maker** | My Shop Dashboard: booth, produk, stok, order, pengiriman, payout |
| **Admin** | Marketplace Admin: user, vendor, verifikasi, moderasi, komisi, refund, audit |

**Penamaan resmi UI** (sesuai PDF):

| Nama lama | Nama resmi |
|---|---|
| Public Marketplace | Discover & Shop / Shop All |
| Vendor Studio | My Shop Dashboard |
| Admin Dashboard | Marketplace Admin |
| Create Bazaar Booth | Open Your Shop |
| Vendor Orders | My Orders |

Istilah yang dipakai di UI: "Your Booth", "Meet the Makers", "Shop Local Makers".

---

## 5. Modul platform

```
VOXBAZAAR
├── Buyer Portal        akun, discovery, cart, checkout, order, pesan ke maker
├── My Shop Dashboard   booth, produk, stok, order, shipping, payout, analitik
├── Marketplace Admin   user, vendor, verifikasi, moderasi, komisi, refund, audit
├── Marketing Engine    kupon, promosi, SEO, email (Phase 2), AI (Phase 3)
└── Backend & API       auth, RBAC, logika bisnis, order orchestration, notifikasi
     └── Integrasi: Stripe Connect · Stripe Tax · Shippo · Email · Analytics
```

### Fitur kunci

- **Booth seller:**
  - URL sendiri `voxbazaar.com/shop/nama`.
  - Logo, cover, dan warna brand.
  - Cerita maker, koleksi, dan kebijakan toko.
  - Tombol pesan ke seller.
- **Produk:**
  - Variasi (ukuran, warna, bahan), dengan harga bisa berbeda per variasi.
  - Personalisasi, made-to-order, dan waktu proses.
  - Stok dan peringatan stok rendah.
  - Harga sale, foto dan video.
- **Discovery:**
  - Pencarian dan filter kategori, tipe (handmade, personalized, made-to-order, vintage), lokasi, dan harga.
  - **Shop Local Makers** per negara bagian, termasuk local pickup.
- **Multi-vendor checkout (kritis):** satu checkout menghasilkan beberapa **vendor sub-order**, masing-masing dengan ongkir, fulfillment, tracking, dan payout sendiri.
- **Komunikasi:** pesan buyer ke seller sebelum dan sesudah order, serta notifikasi otomatis (order, pengiriman, delivery).

---

## 6. Prinsip yang tidak boleh dilanggar

1. **Uang selalu integer dalam cents.** Tidak pernah float.
2. **Semua kalkulasi harga, fee, pajak, dan payout dilakukan di backend.** Frontend hanya menampilkan.
3. **Cart tidak boleh mengasumsikan satu vendor.** Struktur wajibnya: Order induk → Vendor Order → Order Item.
4. **Pembayaran memakai Stripe Connect** (pola *separate charges and transfers*). Dilarang menampung dana di satu rekening lalu membayar seller secara manual.
5. **Pajak dirancang sejak awal.** VoxBazaar bertindak sebagai *marketplace facilitator*, misalnya Virginia dengan ambang lebih dari $100k atau 200 transaksi per tahun. Konsultasi ke ahli pajak AS sebelum transaksi nyata pertama.
6. **Verifikasi seller sesuai INFORM Consumers Act** untuk high-volume seller (200+ transaksi dan $5k+ dalam 12 bulan).
7. **Privasi seller rumahan.** Alamat rumah tidak pernah ditampilkan publik; lokasi hanya sampai tingkat kota.
8. **Isolasi data multi-tenant.** Seller tidak bisa mengakses data seller lain.
9. **Status memakai enum, bukan string bebas.** Transisi status (order, verifikasi seller, refund) divalidasi dan tercatat di riwayat.
10. **Stok dijaga dengan transaksi database**, supaya produk tidak terjual melebihi persediaan.

---

## 7. Tech stack yang disepakati

**Prinsip:** satu bahasa (TypeScript) dari frontend sampai backend, supaya tim kecil bisa berpindah tugas antar-sprint dan tipe data dibagi bersama.

| Lapisan | Teknologi |
|---|---|
| Bahasa | TypeScript |
| Struktur repo | Monorepo **pnpm + Turborepo** |
| Web (buyer, My Shop, admin) | **Next.js** (SSR/SEO) + **Tailwind CSS** |
| Mobile (Android APK + iOS) | **Expo (React Native)** + NativeWind, build lewat **EAS Build** |
| Backend API | **Node.js + Fastify** |
| Validasi dan kontrak API | **Zod**, lalu OpenAPI/Swagger otomatis |
| Database | **PostgreSQL** |
| ORM dan migrasi | **Prisma** |
| Auth | JWT access token (15 menit) + refresh token (httpOnly cookie untuk web, secure storage untuk mobile), library `jose` |
| Pembayaran | **Stripe Connect** |
| Pajak | **Stripe Tax** |
| Pengiriman | **Shippo** (USPS, UPS, FedEx; tarif, label, tracking) |
| Media | Cloudflare R2 / AWS S3 + Cloudinary |
| Email transaksional | Resend / Postmark |
| Background job | BullMQ + Redis (email, webhook Stripe, payout) |
| Pencarian | PostgreSQL full-text, lalu Meilisearch saat besar |
| Hosting | Vercel (web), Railway/Render/Fly.io region US East (API), Neon/Supabase/RDS (DB) |
| CI/CD | GitHub Actions (lint, test, dan build di setiap PR; auto-deploy ke staging) |
| Monitoring dan analitik | Sentry, PostHog |
| Testing | Vitest (unit), Supertest (API), Playwright (E2E), koleksi Postman |

### Struktur monorepo

```
voxbazaar/
├── apps/
│   ├── web/       Next.js — Buyer Portal, My Shop Dashboard, Marketplace Admin
│   ├── mobile/    Expo — app Android & iOS
│   └── api/       Fastify — satu API untuk web & mobile
└── packages/
    └── shared/    schema Zod, tipe data, API client
```

### Arsitektur backend: modular monolith

Satu codebase dan satu deploy, dengan modul yang terpisah tegas:

`auth · users · vendors · shops · catalog · inventory · cart · orders · payments · payouts · shipping · tax · messaging · admin · audit`

Alurnya: **routes → controllers → services → repositories**. Akses data selalu lewat *repository interface*, sehingga backend bisa dikembangkan dengan mock sebelum database siap. Microservices tidak dipakai di tahap ini.

---

## 8. Model data (entitas inti)

| Area | Entitas |
|---|---|
| Users | users, roles, sessions |
| Vendors | vendor_profiles, vendor_verifications, business_details |
| Shops | shops (booth), shop_themes, shop_policies |
| Catalog | products, product_variants, product_media, categories, personalization_fields |
| Inventory | stock, skus, inventory_movements |
| Shopping | carts, cart_items, wishlists |
| Orders | **orders** (induk) → **vendor_orders** (sub-order) → **order_items** |
| Payments | transactions, platform_fees, refunds, disputes |
| Payouts | seller_balances, transfers, payout_history |
| Shipping | addresses, shipping_profiles, packages, rates, labels, tracking |
| Tax | tax_calculations, tax_records |
| Messaging | conversations, messages |
| Marketing | coupons, campaigns (Phase 2) |
| Reviews | reviews, review_moderation (Phase 2) |
| Compliance | consents, audit_logs, reports |

**Uji arsitektur wajib** (dari PDF): demonstrasikan **satu checkout berisi produk dari 3 vendor** yang diproses, dibayar, dipecah menjadi 3 vendor order, lalu dibayarkan ke masing-masing seller.

---

## 9. Metode SDLC: Hybrid Agile

Waterfall murni terlalu kaku, karena asumsi bisnis belum tervalidasi. Agile murni berisiko di area uang dan pajak. Karena itu kita memakai gabungan tiga tahap:

### Tahap A — Sprint 0 / Fondasi (2–4 minggu, plan-driven)
- ERD final (order, sub-order, payment, payout, tenant).
- Desain alur dana Stripe Connect.
- Setup monorepo, CI/CD, staging, dan hosting.
- Migrasi backend awal ke Fastify + Zod + Prisma.
- **Gate:** POC checkout 3 vendor dengan Stripe test mode harus lolos sebelum lanjut.

### Tahap B — Scrum (sprint 2 minggu)
- **Sprint Planning:** ambil item dari backlog sesuai prioritas Product Owner.
- **Daily standup:** 15 menit.
- **Sprint Review:** demo yang berfungsi di staging, bukan screenshot.
- **Retrospective:** di akhir setiap sprint.

**Definition of Done** (5 status dari PDF, ditambah satu):
1. Designed
2. Developed
3. Functionally implemented
4. Integrated with external services
5. Tested and approved
6. *(tambahan)* Ter-deploy di staging

**Alur Git:**
- Buat branch `feature/...`, lalu buka pull request.
- Minimal 1 reviewer, dan CI harus hijau sebelum merge.
- Area **payments, payouts, dan tax wajib 2 reviewer** dan wajib punya test.

### Tahap C — Lean pilot (build, measure, learn)
- Pilot Northern Virginia dengan 50–100 founding seller.
- Data pilot menentukan backlog berikutnya, termasuk validasi harga dan fee.

---

## 10. Roadmap

| Sprint | Fokus | Hasil |
|---|---|---|
| 0 | Monorepo, CI/CD, staging, ERD, migrasi backend, auth mode mobile | Fondasi siap |
| 1 | Auth & RBAC (sudah ada), onboarding dan verifikasi seller | Seller bisa daftar dan diverifikasi |
| 2 | Booth digital (shop), produk, variasi, personalisasi, stok | Seller bisa membuka toko |
| 3 | Discovery: Shop All, pencarian, filter, Shop Local | Buyer bisa menemukan produk |
| 4 | Cart multi-vendor, order induk dan sub-order | Checkout tanpa pembayaran nyata |
| 5 | **POC Stripe Connect, split payout 3 vendor** | Gate: tidak lanjut sebelum lolos |
| 6 | Shippo, Stripe Tax, refund dan pembatalan | Transaksi lengkap |
| 7 | Marketplace Admin, moderasi, pesan buyer–seller, notifikasi email | Operasional siap |
| 8 | Hardening keamanan, E2E test, PWA, pilot | **Rilis 1: marketplace pilot NoVA** |
| 9–10 | App Expo untuk vendor: produk, kamera, notifikasi order | App seller |
| 11–12 | App Expo untuk buyer, rilis ke Google Play (iOS menyusul) | App buyer |

### Prioritas fitur per fase (PDF)

- **Phase 1 (MVP):**
  - Registrasi buyer dan guest checkout.
  - Registrasi dan verifikasi vendor, booth personal.
  - Produk, stok, variasi, dan personalisasi.
  - Cart multi-vendor, Stripe Connect, dan komisi.
  - Shipping, tracking, manajemen order, refund.
  - Admin dan moderasi, arsitektur pajak, responsif di mobile.
- **Phase 2:** kupon, reviews dan rating, wishlist, Local discovery penuh, analitik seller, abandoned cart, email marketing, featured shops.
- **Phase 3:** AI (listing, SEO, konten, rekomendasi), CRM seller, loyalty, produk digital, ekspansi internasional.

> **AI tidak boleh menunda MVP.** Buktikan dulu bahwa seller bisa listing dan buyer bisa membeli.

---

## 11. Status saat ini

| Item | Status |
|---|---|
| Analisis PDF dan keputusan arah | ✅ Selesai |
| **Backend Fase 1–2** (fondasi, auth, RBAC, rate limit) | ✅ Selesai, **25/25 test lulus**. Ditulis tanpa dependency (Node 22) karena keterbatasan lingkungan; dimigrasi ke Fastify + Zod + Prisma di Sprint 0 dengan logika bisnis dan test yang tetap dipakai |
| Prototype desain interaktif (web) | ✅ Versi putih-biru: home, Shop All dengan filter, halaman produk, booth, bag multi-vendor, checkout, pembagian order dan dana, Open Your Shop |
| Prototype lama (GitHub Pages, React + localStorage) | Dipakai sebagai **referensi visual dan alur**, bukan basis kode production |
| Desain app mobile | ⏳ Disamakan dengan gaya web setelah desain web disetujui |
| Backend berikutnya (vendor, shop, catalog, orders) | ⏳ Berikutnya |

---

## 12. Tim dan alat kerja

**Komposisi minimal:**
- Product Owner (Voxlumedia).
- Scrum Master (bisa dirangkap Tech Lead).
- 2 developer full-stack TypeScript.
- 1 UI/UX designer (paruh waktu).
- QA (atau tanggung jawab bersama dengan test otomatis).

**Alat kerja:**

| Kebutuhan | Alat |
|---|---|
| Backlog dan sprint | Jira / Linear / GitHub Projects |
| Desain | Figma |
| Komunikasi | Slack / Discord |
| Dokumentasi | Notion / Confluence |
| Uji API | Postman |
| Asisten koding | **Claude Code di VS Code**, dengan `CLAUDE.md` di root repo berisi stack, aturan wajib (bagian 6), perintah, dan istilah resmi |

**Laporan mingguan** (diminta PDF) mencakup: layar yang selesai, endpoint selesai dan pending, ERD, rencana Stripe dan Shippo, keamanan, status multi-vendor checkout, admin, test dan bug, serta deployment. Setiap item ditandai dengan 5 status DoD.

---

## 13. KPI pilot

| KPI | Target awal |
|---|---|
| Founding sellers | 100 |
| Produk terdaftar | 1,000 |
| Profil seller lengkap | 90%+ |
| Aktivasi seller | 70%+ |
| Pembeli dalam 90 hari pertama | 250 |
| Order sukses | 98%+ |
| Repeat purchase dan retensi seller | Dipantau bulanan |

Ukur seller yang **benar-benar listing dan menerima order**, bukan sekadar jumlah registrasi.

---

## 14. Keputusan terbuka dan risiko

- [ ] Konfirmasi final wilayah seller (rekomendasi: AS dulu, infrastruktur siap internasional).
- [ ] Validasi harga paket dan fee 3–5% dengan calon seller.
- [ ] Konsultasi pajak dan legal AS sebelum transaksi nyata pertama.
- [ ] Pastikan Voxlumedia (entitas AS) memegang akun Stripe platform, kode sumber, dan merek.
- [ ] Trademark clearance "VoxBazaar" dan ketersediaan domain.
- [ ] Kebijakan Google Play untuk langganan seller di app. Opsi aman: langganan hanya dibeli lewat web.
- [ ] Siapkan foto produk dan maker asli untuk demo dan pilot.
