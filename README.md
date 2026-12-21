# Noesa Craft — Frontend (Web Client)

Aplikasi web untuk **Noesa Craft** (sebelumnya Nusa ERP), platform ERP modular untuk bisnis di Indonesia (dimulai dari UMKM). Repo ini hanya berisi frontend. REST API-nya ada di repo terpisah: **`noesaqraft-backend`** (NestJS + Prisma + PostgreSQL).

- Antarmuka ala "Business Operating System": **topbar kontekstual, workspace tabs, app launcher, command palette (Ctrl+K)**. Tidak memakai sidebar permanen.
- Menu, view, filter, dan alur kerja setiap modul mengikuti **Odoo 19**; kodenya ditulis sendiri.
- Bahasa UI: **Inggris**. Dokumen cetak (PDF, struk) tetap Bahasa Indonesia, dihasilkan oleh backend.

---

## 1. Teknologi

| Lapisan | Teknologi |
| :-- | :-- |
| Framework | Vue 3 (Composition API) + TypeScript |
| Build tool | Vite 6 |
| UI kit | Vuetify 3 + `@mdi/font` |
| State | Pinia |
| Routing | Vue Router 4 |
| HTTP | `apiClient` (fetch, cookie HttpOnly, normalisasi error) |
| Cek tipe | `vue-tsc` |
| Package manager | pnpm 9 |

---

## 2. Modul / layar

Layar ada di `src/views/<modul>` dengan akses API di `src/features/<modul>`:

`accounting`, `activities`, `admin` (pengguna, perusahaan, modul, lisensi), `analytics`, `auth`, `commercial`, `contacts`, `crm`, `garment`, `inventory`, `invoicing`, `manufacturing`, `pos`, `products`, `projects`, `purchase`, `restaurant`, `retail`, `sales`, serta `WorkspaceHome` dan `SystemHealthView`.

Modul tampil sesuai manifest dan entitlement lisensi yang dikirim backend (modul yang belum dipasang tidak muncul di menu).

---

## 3. Struktur folder

```
noesaqraft-frontend/
├── index.html
├── vite.config.ts
├── src/
│   ├── main.ts                # entry: Vuetify, Pinia, router, styles
│   ├── App.vue
│   ├── router/                # route + meta (layout: 'focus' untuk layar tanpa shell, mis. POS)
│   ├── layouts/               # shell ERP (topbar, workspace tabs, launcher)
│   ├── views/<modul>/         # halaman per modul
│   ├── features/<modul>/      # service API + composable domain (api/*.service.ts)
│   ├── components/
│   │   ├── common/            # DataTable, PageHeader, RecordHeader, ConfirmDialog, KanbanBoard, ToneChip, ...
│   │   ├── fragments/         # SearchField, FilterToolbar, ViewSwitcher, RecordSmartButtons, ...
│   │   └── erp/               # ErpStatusChip dan komponen ERP lain
│   ├── composables/           # useRequest, useTabNavigation, useTabBack, useViewModeSwitch, useLeaveGuard, ...
│   ├── stores/                # store Pinia ringan (state UI)
│   ├── lib/api-client.ts      # satu-satunya klien HTTP
│   ├── plugins/               # Vuetify dan plugin lain
│   └── styles/                # tokens.css, workspace-pages.css (kelas wp-*)
├── core-manifest/             # kontrak bersama dengan backend (lihat bagian 8)
├── tools/ui-qa/shot.mjs       # alat QA visual (screenshot + probe DOM)
└── docs/                      # dokumentasi arsitektur, desain, dan rencana fase
```

---

## 4. Prasyarat

- Node.js 20.x atau 22.x LTS
- pnpm 9 (`corepack enable && corepack prepare pnpm@9.15.5 --activate`)
- **Backend `noesaqraft-backend` berjalan** (default `http://localhost:4000/api/v1`) beserta database PostgreSQL-nya

---

## 5. Menjalankan secara lokal

```bash
# 1. Environment
cp .env.example .env

# 2. Dependensi (otomatis membangun core-manifest lewat postinstall)
pnpm install

# 3. Jalankan dev server
pnpm dev
```

Buka `http://localhost:3000`. Pastikan backend sudah jalan lebih dulu.

Login development (dibuat oleh backend saat bootstrap):

| Email | Password | Peran |
| :-- | :-- | :-- |
| `admin@nusa.erp` | `Admin123!` | system-admin (HQ + JKT01) |
| `staff@nusa.erp` | `Staff123!` | employee (hanya JKT01) |

---

## 6. Environment

Vite hanya mengekspos variabel berawalan `VITE_`.

| Variabel | Default | Keterangan |
| :-- | :-- | :-- |
| `VITE_API_BASE_URL` | `http://localhost:4000/api/v1` | URL dasar API backend (termasuk prefix `/api/v1`) |
| `VITE_APP_NAME` | `Noesa Craft` | Nama aplikasi |

Untuk produksi, `VITE_API_BASE_URL` harus menunjuk ke API Anda, dan origin web ini harus didaftarkan di `ALLOWED_ORIGINS` pada backend (karena cookie sesi HttpOnly dan CORS whitelist).

---

## 7. Script

| Perintah | Fungsi |
| :-- | :-- |
| `pnpm dev` | Dev server Vite (port 3000) |
| `pnpm build` | Bangun `core-manifest`, `vue-tsc --noEmit`, lalu `vite build` ke `dist/` |
| `pnpm preview` | Pratinjau hasil build |
| `pnpm typecheck` | Cek tipe (`vue-tsc`) |
| `pnpm build:manifest` | Bangun paket `core-manifest` |

Setelah mengubah `core-manifest`, jalankan `pnpm build:manifest` dan restart Vite dengan `pnpm dev --force` (Vite menyimpan salinan pra-bundle).

---

## 8. Paket `core-manifest`

Berisi kontrak yang harus identik dengan backend: `validateTaxIdentity` (NPWP/NIK/NITKU), `computeTaxedLine` / `sumLineAmounts` (PPN, untuk pratinjau), katalog fitur lisensi, tipe navigasi, permission, dan DTO. Paket ini **disalin di kedua repo**. **Jika diubah di sini, salin perubahan yang sama ke `noesaqraft-backend/core-manifest`** (dan sebaliknya) supaya validasi dan perhitungan tidak berbeda antara UI dan API.

---

## 9. Konvensi kode

- Alur: **page → composable/store → `features/<modul>/api` service → `apiClient`**. Jangan memanggil `fetch` langsung dari view.
- Pakai ulang `components/common` dan `components/fragments` (`DataTable`, `SearchField`, `FilterToolbar`, `ViewSwitcher`, `RecordHeader`, `RecordSmartButtons`, `ConfirmDialog`, ...). Jangan menduplikasi tabel, pencarian, atau paginasi.
- Form buat/ubah adalah **halaman penuh di workspace tab**. Modal hanya untuk konfirmasi.
- **Navigasi**: menu, launcher, Ctrl+K, dan URL membuka tab baru (`workspace.openTab(…, { root: true })`). Apa pun yang dibuka dari dalam halaman masuk ke tab aktif dan menambah breadcrumb (`PageHeader`). Form kembali dengan `useTabBack()`, pergantian tampilan dengan `useViewModeSwitch()`.
- **Filter tabel** tetap di toolbar halaman, tidak diduplikasi ke navbar. Referensi lintas modul tetap di modul kontekstual (mis. `/sales/customers`).
- **Desain**: token di `src/styles/tokens.css` (palet *Azure & Navy*: `--erp-action` #1664C0 untuk tombol utama, `--erp-link` untuk tautan, tinta navy #0E1B33). Semua tabel rata kiri lewat aturan global; jangan menambah `align`/`text-right` di tabel. Status dokumen memakai `ErpStatusChip` atau `ToneChip`. Form dengan perubahan belum tersimpan memakai `useLeaveGuard`.
- **Bahasa UI**: Inggris, mengikuti [`docs/ui-language-glossary.md`](docs/ui-language-glossary.md).
- **KISS, DRY, YAGNI**: tidak menambah library state/data baru tanpa alasan kuat.

Standar visual lengkap: [`docs/ui-overhaul-design-system.md`](docs/ui-overhaul-design-system.md) dan [`DESIGN.md`](DESIGN.md).

### QA visual

```bash
# butuh Chrome/Edge terpasang; backend dan frontend harus berjalan (sebaiknya stack uji terpisah)
node tools/ui-qa/shot.mjs plan.json
```

Variabel: `QA_WEB` (default `http://localhost:3000`), `QA_API` (default `http://localhost:4000/api/v1`), `QA_CHROME` (path browser). Probe tersedia: `tables`, `overflow`, `tabs`. Format `plan.json` dijelaskan di komentar awal `tools/ui-qa/shot.mjs`.

---

## 10. Dokumentasi

| Dokumen | Isi |
| :-- | :-- |
| [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md) | Kontrak produk dan aturan kerja (dibagikan dengan repo backend) |
| [`DESIGN.md`](DESIGN.md) | Arah desain |
| [`docs/ui-overhaul-design-system.md`](docs/ui-overhaul-design-system.md) | Standar UI saat ini |
| [`docs/ui-ux-design-system.md`](docs/ui-ux-design-system.md) | Sistem desain UI/UX |
| [`docs/architecture-overview.md`](docs/architecture-overview.md) | Arsitektur sistem |
| `docs/phase-*-plan.md` | Rencana tiap fase |
| `docs/manual-testing-guide-phase-*.md` | Panduan uji manual |

> Dokumen di `docs/` ditulis saat proyek masih satu repo. Perintah seperti `pnpm dev:web` sekarang menjadi `pnpm dev`, dan `pnpm dev:api` dijalankan dari repo backend.

---

## 11. Repo terkait

- **Backend**: `noesaqraft-backend` (NestJS + Prisma + PostgreSQL). Semua data dan aturan bisnis ada di sana; frontend hanya menampilkan dan memanggil API.

## 12. Kontribusi

1. Baca `AGENTS.md`, `CLAUDE.md`, dan dokumen fase yang relevan sebelum mengubah UI.
2. Untuk pekerjaan UI, ikuti standar di `docs/ui-overhaul-design-system.md` dan verifikasi dengan `tools/ui-qa/shot.mjs`.
3. Jalankan `pnpm typecheck` dan `pnpm build` sebelum membuat PR.
4. Jangan menyatakan fitur selesai sebelum diverifikasi.
