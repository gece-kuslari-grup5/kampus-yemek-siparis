# Kampüs Yemek Sipariş Uygulaması

Düzce Üniversitesi Yönetim Bilişim Sistemleri (YBS) 471 - Yazılım Yönetimi dersi kapsamında, Agile/Scrum metodolojisiyle geliştirilen dönem projesidir.

## 👥 Ekip — Grup 5 (Gece Kuşları) & Sprint 1 Rolleri
- **Product Owner:** Tuğba Turan
- **Scrum Master:** Nisa Çetin
- **Geliştirici:** Lara Demiralp
- **Geliştirici:** Ahmet Oğuz Çavdar
- **Geliştirici:** İsmail Demirağ

## 🎯 Proje Amacı ve Kapsamı
Bu projenin temel amacı, öğrencilerin günlük yemekhane menüsünü önceden görüntüleyebilmesini, porsiyon kapasitesi dolmadan rezervasyon oluşturabilmesini, yemekhaneye geliş saatini seçebilmesini ve 'al götür / yemekhanede ye' tercihlerini yönetebilmesini sağlayan dijital bir altyapı sunmaktır.
- *Not:* Online ödeme ve bakiye yükleme işlemleri projenin bu aşamasında kapsam dışı bırakılmıştır.

## 🛠️ Kullanılan Teknolojiler ve Araçlar
- **Yönetim & Planlama:** Jira (Scrum Board, Backlog, Sprint Yönetimi)
- **Versiyon Kontrol:** GitHub (Branch stratejisi: `main`, `develop`, `feature/*`)
- **Arayüz Tasarımı:** Figma
- **Prototipleme:** HTML5, CSS3, JavaScript (VS Code)



## 👥 Ekip — Grup 5 (Gece Kuşları) & Sprint 2 Rolleri
- **Product Owner:** İsmail Demirağ
- **Scrum Master:** Ahmet Oğuz Çavdar
- **Geliştirici:** Tuğba Turan
- **Geliştirici:** Lara Demiralp
- **Geliştirici:** Nisa Çetin

## 📁 Proje Yapısı
- `/docs` — Sprint planlama, daily loglar ve süreç raporları
- `/assets` (veya `/design`) — Figma tasarım çıktıları, ikonlar ve görsel varlıklar
- `/src` — Arayüz ve prototip kod dosyaları

- ## 👥 Ekip — Grup 5 (Gece Kuşları) & Sprint 3 Rolleri
- **Product Owner:** Ahmet Oğuz Çavdar
- **Scrum Master:** İsmail Demirağ
- **Geliştirici:** Lara Demiralp
- **Geliştirici:** Nisa Çetin 
- **Geliştirici:** Tuğba Turan

## Localhost'ta çalıştırma

Proje klasöründe aşağıdaki komutu çalıştır ve [Kampüs Yemek](http://localhost:8000) adresini aç.

```powershell
cd kampus-yemek-siparis
python -m http.server 8000 --bind localhost
```

Komut yalnızca HTML, CSS ve JavaScript dosyalarını sunar. İki sekmede aynı adresi ve portu kullan. Tarayıcı, verileri adres ve port bazında saklar.

## Demo hesapları

Üst menüdeki **Demo hesap** listesinden hesap seç. Hesap seçimi sekmeye özeldir ve sekme yenilendiğinde korunur. Yönetici rol değişikliklerini kaydettiğinde etkin sekmelerde navigasyon güncellenir.

| Hesap | Başlangıç rolü | Ekranlar |
| --- | --- | --- |
| Ece Akın | Öğrenci | Menü, Aylık Menü, Rezervasyonlarım |
| Deniz Yılmaz | Öğrenci | Menü, Aylık Menü, Rezervasyonlarım |
| Mert Kaya | Yemekhane Personeli | Rezervasyon Yönetimi, İptal Edilen Rezervasyonlar |
| Selin Demir | Sistem Yöneticisi | Sistem Yönetimi, Raporlar |

Demo hesap seçimi yerel prototipe özgüdür. Yönetim ekranının erişilebilir kalması için en az bir kullanıcı sistem yöneticisi rolünde kalır.

## Sprint 3

| Jira | Özellik |
| --- | --- |
| KYS-19 / US-14 | Profilde aktif rezervasyonlar ve yeniden eskiye sıralanmış geçmiş siparişler ayrı bölümlerde gösterilir. |
| KYS-21 / US-16 | Örnek alerjen etiketleri, çoklu hariç tutma filtresi ve filtreleri temizleme. Alerjen bilgisi eksik yemekler, alerjen filtresi açıkken gizlenir. |
| KYS-13 / US-08 | Onay, teslim, iptal ve teslim alınmadı durumları profilde görünür. Yalnızca teslim saati sona ermemiş onaylı kayıtlar düzenlenebilir veya iptal edilebilir. |
| KYS-20 / US-15 | Günlük ve aylık menüde kategori ve alerjen filtreleri birlikte uygulanır. Vegan ve içecek filtreleri mevcut menü gruplarıyla birlikte kullanılır. |
| KYS-14 / US-09 | Personel tablosunda tarih, saat ve durum filtreleri, öğrenci adı veya numarayla arama, onaylı teslim ve süre dolduğunda No-Show işlemleri. |
| KYS-15 / US-10 | Demo hesap rolleri, rezervasyon günleri ve tarih aralığı, öğrenci sınırı, günlük ve saatlik kapasiteler düzenlenebilir. |
| KYS-22 / US-17 | Seçilen tarihin pazartesi–pazar haftasına ait durum, gün ve saat aralığı dağılımları ile en yoğun saat ve No-Show oranı. |
| KYS-23 / US-18 | Personel iptalleri zaman damgasıyla ve en yeni kayıt önce olacak şekilde görür. Aynı sekmedeki değişiklikler özel etkinlikle, diğer sekmelerdeki değişiklikler `storage` etkinliğiyle yansır. |

Başlangıçta öğrenci başına günlük limit 1, toplam günlük kapasite 500 ve rezervasyon aralığı bugün ile yarındır. Hizmet günleri pazartesi–cuma, 11.00–17.00 arası saatlik kapasiteler sırasıyla 150, 250, 150, 150, 150 ve 150'dir. Tarih ve saat hesapları İstanbul saatine göre yapılır. Günlük toplam kapasite ve saatlik kapasite ayrı ayrı kontrol edilir. Günlük toplamda bir rezervasyon bir öğünlük porsiyon sayılır. İptal edilen kayıt saatlik ve günlük kapasiteyi serbest bırakır ve önceki kurala uygun olarak öğrencinin günlük işlem sınırına sayılır.

## Yerel veri

| Anahtar | İçerik |
| --- | --- |
| `localStorage.kys_reservations` | Ortak rezervasyon dizisi. Kimlik, öğrenci, yemekler, tarih, saat, teslim yöntemi, durum ve işlem zaman damgaları. |
| `localStorage.kys_users` | Demo hesaplarının kimliği, adı ve rolü. |
| `localStorage.kys_settings` | Öğrenci limiti, günlük kapasite, saatlik kapasiteler, hizmet günleri ve bugüne göre tarih aralığı. |
| `sessionStorage.kys_account` | Sekmede seçili demo hesabının kimliği. |

Eski rezervasyonlar okunurken mevcut formata uyarlanır ve ilk yazma işleminde aynı anahtara kaydedilir. Eski kayıtlarda saklanmamış iptal tarihleri “Kayıt yok” olarak gösterilir. Önceden teslim saati geçtiği için tamamlandı görünen kayıtlar, uygun olduklarında personel tarafından sonuçlandırılabilir. Başlangıçta rezervasyon listesi boş gelir.

## Yerel test

1. Aynı localhost adresini iki sekmede aç. İlkinde Ece Akın, ikincisinde Mert Kaya hesabını seç.
2. İstanbul saatine göre açık bir günde gelecekteki bir saat aralığını seçerek rezervasyon oluştur. Profildeki onaylı kaydı ve personel tablosundaki aynı rezervasyon numarasını kontrol et. Personel ekranında ad, tarih, saat ve durum filtrelerini dene.
3. Personel ekranında **Teslim Edildi** işlemini onayla. Öğrenci sekmesindeki kaydın **Geçmiş Siparişlerim** bölümüne geçtiğini ve yenileme sonrası durumun korunduğunu doğrula.
4. Deniz hesabıyla bir rezervasyon oluşturup iptal et. Diğer sekmede iptal sayısını, yeni kaydın konumunu, zaman damgasını ve teslim işleminin kapalı olduğunu kontrol et.
5. Menülerde **İçecek** kategorisini seç. Süt ve süt ürünlerini hariç tutunca Ayran'ın gizlendiğini, filtreleri temizleyince geri geldiğini doğrula. Birden fazla alerjen seçimini de dene.
6. Selin hesabıyla günlük kapasiteyi 2, bir saat aralığının kapasitesini 1 yap. İlk rezervasyon dolu saati kapatmalı, ikinci rezervasyon günlük kapasiteyi kapatmalı. Günlük öğrenci sınırı, hizmet günleri ve tarih aralığı değişikliklerini ikinci sekmede dene.
7. Süresi dolmuş bir rezervasyonu personel ekranında **Teslim Alınmadı** olarak işaretle. Aynı hafta bir teslim ve bir No-Show varsa, iptal ve açık kayıt sayısı ne olursa olsun oran %50 olmalı. Kayıtsız bir haftada değerler sıfır olmalı.
8. Mobil genişlikte personel tablosunu yatay kaydır. Tarayıcının geliştirici araçlarında JavaScript hatası olup olmadığını ve yenilemeden sonra ayarların hâlâ geçerli olduğunu kontrol et.


## Otomatik Kontroller (KYS-43)

![Proje Kontrolleri](https://github.com/gece-kuslari-grup5/kampus-yemek-siparis/actions/workflows/check.yml/badge.svg)

Projede harici paket kurulumu gerektirmeyen temel kontrol ve smoke test adımları tanımlıdır. Kontrol scripti (`scripts/check.mjs`) yerel olarak veya GitHub Actions (`.github/workflows/check.yml`) üzerinden çalıştırılabilir.

### Nasıl çalıştırılır?

Node.js kuruluysa proje klasöründe şu komutlardan birini çalıştırman yeterli:

```powershell
node scripts/check.mjs
# veya
npm run check
# veya
npm test
```

### Kontrol edilen adımlar

- Git çakışma (`conflict`) işareti taraması
- JSON doğrulama (`package.json`, `tsconfig.json`)
- JavaScript sözdizimi kontrolü (`node --check`)
- HTML yapı, `id` tekilliği ve yerel dosya bağlantısı kontrolü (`index.html`)
- CSS blok dengesi kontrolü (`style.css`)
- ES Module `import` / `export` tutarlılığı
- Bellek içi temel smoke testler (`store.js`, `src/menu-data.js`, `announcements.js`, `notifications.js`)

### İlk yeşil (pass) koşum kanıtı

- **Yerel test ortamı:** Node.js `v26.15.1`
- **GitHub Actions:** [Proje Kontrolleri #2 — Başarılı koşum (PR #24)](https://github.com/gece-kuslari-grup5/kampus-yemek-siparis/actions/runs/50606092011) (iş akışı `main`, `develop`, `feature/**` push ve `main` / `develop` PR'larında otomatik çalışır)

```text
> node -v
v26.15.1

> node scripts/check.mjs
Kampus Yemek - temel kontrol kosumu (23 dosya taraniyor)

PASS  Git cakisma (conflict) isareti yok
PASS  JSON dogrulama: package.json
PASS  JSON dogrulama: tsconfig.json
PASS  JS sozdizimi: announcements.js
PASS  JS sozdizimi: features.js
PASS  JS sozdizimi: management.js
PASS  JS sozdizimi: notifications.js
PASS  JS sozdizimi: script.js
PASS  JS sozdizimi: scripts/check.mjs
PASS  JS sozdizimi: src/menu-data.js
PASS  JS sozdizimi: src/ui.js
PASS  JS sozdizimi: store.js
PASS  HTML yapi ve yerel baglantilar: index.html
PASS  CSS blok dengesi: style.css
PASS  ES Module import/export tutarliligi
PASS  Smoke test: store.js ve src/menu-data.js
PASS  Smoke test: announcements.js (KYS-25)
PASS  Smoke test: notifications.js (KYS-17)

Sonuc: 18 basarili, 0 basarisiz.
```

