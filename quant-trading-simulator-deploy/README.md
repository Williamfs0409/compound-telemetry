# QUANT ENGINE v2.4 — Trading Compounding vs Fixed Risk Simulator

Aplikasi web statis (*zero-build*, HTML/CSS/JS murni) untuk mensimulasikan pertumbuhan saldo trading **Compounding** vs **Fixed Risk** secara interaktif dengan bingkai grafik berkoordinat tetap (*fixed XY*), animasi 60fps, dukungan rasio **Risk-to-Reward (RR) di bawah 1**, serta pemodelan potongan biaya/komisi per trade.

## Fitur Utama

- **Fixed-Frame HTML5 Canvas (60fps):** Bingkai sumbu X dan Y terkunci permanen sehingga grafik tidak melompat saat menggeser slider, lengkap dengan interpolasi *smooth lerp* dan *crosshair* interaktif.
- **Compounding vs Fixed Risk + Ghost Line:** Menampilkan dampak gerusan biaya/komisi (% dari modal) secara langsung dibandingkan kurva tanpa biaya (*Ghost Line* putus-putus).
- **Dukungan RR < 1 hingga 1:50:** Mendukung skenario *high win-rate* seperti `1:0.5` maupun *high RR* seperti `1:10`, lengkap dengan tombol preset cepat (`1:0.5`, `1:1`, `1:2`, `1:5`, `1:10`).
- **Telemetri Expectancy & Breakeven Win Rate:** Menghitung otomatis *Net Expectancy* per trade dan *Breakeven Win Rate* (sebelum dan sesudah biaya).
- **Tabel Proyeksi & Ekspor CSV:** Tersedia tab tabel ringkas maupun per-trade yang dapat diunduh sebagai file `.csv`.
- **Quant HUD Topbar:** Dilengkapi indikator LED status berkedip (`SYS:ONLINE`, `60FPS ENGINE`, `FEE`), toggle Ghost Line, tombol Reset, dan jam live **WIB**.

## Struktur Direktori

```text
.
├── .github/
│   └── workflows/
│       └── deploy.yml      # Auto-deploy ke GitHub Pages saat push ke main
├── assets/
│   └── favicon.svg         # Ikon tab browser
├── css/
│   └── styles.css          # Tema Quant HUD dark high-contrast
├── js/
│   └── app.js              # Engine kalkulasi & render Canvas 60fps
├── index.html              # Halaman utama
├── vercel.json             # Konfigurasi static hosting Vercel
├── .gitignore
├── LICENSE
└── README.md
```

## Cara Menjalankan Lokal

Tidak perlu `npm install` atau proses *build*. Cukup buka `index.html` langsung di browser, atau jalankan server lokal ringan:

```bash
python3 -m http.server 8080
```

Lalu buka `http://localhost:8080`.

## Cara Deploy ke GitHub Pages

1. Ekstrak seluruh isi file ZIP ini ke folder repository lokal Anda (pastikan `index.html` berada di root repo).
2. Commit dan push ke branch `main`:

```bash
git init
git add .
git commit -m "Initial deploy: Quant Engine v2.4 Trading Simulator"
git branch -M main
git remote add origin https://github.com/USERNAME/NAMA-REPO.git
git push -u origin main
```

3. Buka repository Anda di GitHub → **Settings** → **Pages** → pada bagian **Build and deployment**, ubah **Source** menjadi **GitHub Actions**.
4. Workflow `.github/workflows/deploy.yml` akan otomatis mempublikasikan situs Anda ke `https://USERNAME.github.io/NAMA-REPO/`.

*(Opsional: Repository ini juga siap langsung di-import ke **Vercel**, **Netlify**, atau **Cloudflare Pages** tanpa konfigurasi build tambahan.)*
