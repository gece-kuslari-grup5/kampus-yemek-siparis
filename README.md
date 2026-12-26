# Kampüs Yemek Sipariş Sistemi

**Kararlı sürüm · [v1.0.0](https://github.com/gece-kuslari-grup5/kampus-yemek-siparis/tree/v1.0.0)**

## Proje tanıtımı

Kampüs Yemek Sipariş Sistemi, öğrencilerin kampüs yemekhanesindeki öğünlerini önceden planlamasına ve personelin teslimatları takip etmesine yönelik bir web prototipidir. Düzce Üniversitesi Yönetim Bilişim Sistemleri (YBS) 471 – Yazılım Yönetimi dersi kapsamında Gece Kuşları (Grup 5) tarafından dört sprintte geliştirilmiştir.

## Projenin amacı ve kapsamı

Öğrenci, yemekhaneye gitmeden önce menüyü ve kalan kapasiteyi görür. Yemeklerini seçer, uygun bir saat aralığı ayırır ve teslim yöntemini belirler. Personel aynı rezervasyon üzerinden teslimi kaydeder. Yönetici, günlük talebi ve teslim alınmayan öğünleri inceleyerek kapasite planlaması yapabilir.

Uygulama localhost üzerinde çalışır. Veriler aynı tarayıcı profilinde saklanır. Kampüs kartına bakiye yükleme ve e-posta doğrulama adımları simülasyondur. Demo hesapları, farklı rollerin iş akışlarını denemek için kullanılır.

## Proje özellikleri

Üst menüdeki **Demo hesap** listesinden bir kullanıcı seçin. Her sekmede farklı bir hesap açabilirsiniz.

| Rol | Başlangıç hesapları | Kullanılabilen işlevler |
| --- | --- | --- |
| Öğrenci | Ece Akın, Deniz Yılmaz | Günlük ve aylık menü, kategori ve alerjen filtreleri, favoriler, stok bildirimleri ve duyurular. Rezervasyon oluşturma, düzenleme, iptal ve sipariş geçmişi. Kampüs kartı bakiyesi, işlem geçmişi ve şifre sıfırlama. |
| Yemekhane personeli | Mert Kaya | Öğrenci adı veya rezervasyon numarasıyla arama, tarih, saat ve duruma göre filtreleme, teslim kaydı, süresi geçen siparişlerin ve iptallerin takibi. |
| Sistem yöneticisi | Selin Demir | Kullanıcı rolleri, hizmet günleri, rezervasyon tarih aralığı, günlük ve saatlik kapasiteler, duyuru yönetimi ve haftalık raporlar. |

### Rezervasyon ve teslim kuralları

- Varsayılan olarak hafta içi hizmet verilir. Öğrenci bugün veya yarın için günde bir rezervasyon oluşturabilir. Tarih ve saat kontrolleri İstanbul saatine göre yapılır.
- Öğrenci en az bir yemek seçer. Her gruptan bir ürün seçilebilir. Teslim seçenekleri **Yemekhanede Ye** ve **Al Götür** olarak sunulur.
- Günlük toplam kapasite 500 öğündür. 11.00–17.00 arasındaki birer saatlik teslim aralıklarında kapasite 12.00–13.00 için 250, diğer aralıkların her biri için 150 kişidir. Günlük ve saatlik sınırlar ayrı ayrı uygulanır.
- Öğrenci, teslim aralığı sona ermeden onaylı rezervasyonunu düzenleyebilir veya iptal edebilir. İptal, günlük ve saatlik kapasiteyi serbest bırakır. İptal edilen kayıt öğrencinin günlük rezervasyon sınırına sayılır.
- Personel, teslim süresi sona erdikten sonra alınmayan öğünü **Teslim Alınmadı (No-Show)** olarak kaydedebilir. Haftalık raporda bu oran, teslim alınmayan öğünlerin teslim edilen ve alınmayan öğünler toplamına bölünmesiyle hesaplanır.

**Alerjen bilgileri** örnek tariflere dayanır. Gerçek ürün içeriklerini temsil etmez. Alerjen filtresi açıkken içeriği bilinmeyen yemekler gizlenir.

## Kullanılan teknolojiler

| Alan | Teknoloji ve kullanım |
| --- | --- |
| Arayüz | HTML5, CSS ve JavaScript ES modülleri. Sayfalar ve formlar tarayıcının DOM API’leriyle oluşturulur. |
| Yerel veri | `localStorage` ortak kayıtları, `sessionStorage` sekmede seçili hesabı saklar. `storage` olayı aynı adresteki sekmeleri günceller. |
| Yerel çalıştırma | Python 3 standart kütüphanesindeki `http.server` uygulama dosyalarını sunar. |
| Kalite kontrolü | Node.js 22, Git ve GitHub Actions ile kaynak dosyaları ve temel işlevler denetlenir. |

## Proje yapısı

Uygulamanın giriş noktası ve başlıca dosyaları aşağıda gösterilmiştir.

```text
kampus-yemek-siparis/
├── index.html                Sayfa iskeleti ve ana menü
├── style.css                 Arayüz ve mobil ekran stilleri
├── script.js                 Gezinme, günlük ve aylık menü, filtreler
├── features.js               Rezervasyon, kapasite ve profil
├── management.js             Personel, yönetici ve rapor ekranları
├── store.js                  Demo hesaplar, ayarlar ve yerel veri işlemleri
├── notifications.js          Favoriler ve menü bildirimleri
├── announcements.js          Duyuruların yönetimi ve gösterimi
├── wallet.js                 Kampüs kartı ve işlem geçmişi
├── password-reset.js         Şifre sıfırlama simülasyonu
├── src/
│   ├── menu-data.js          Menü döngüsü, kategoriler ve alerjenler
│   └── ui.js                 Ortak arayüz seçicileri ve gün adları
├── public/favicon.svg        Uygulama simgesi
├── scripts/check.mjs         Otomatik kontroller
├── .github/workflows/check.yml  GitHub Actions iş akışı
├── .mise.toml                Geliştirme araçlarının sürümleri
├── package.json              Paketler ve çalıştırma komutları
└── pnpm-lock.yaml            Kilitlenmiş paket sürümleri
```

## Scrum ve sprint yönetimi

Ekip, işleri Jira üzerinde takip etmiş, kaynak kodu GitHub dalları ve pull request’ler üzerinden birleştirmiştir.

| Sprint | Product Owner | Scrum Master | Developer |
| --- | --- | --- | --- |
| 1 | Tuğba Turan | Nisa Çetin | Lara Demiralp, Ahmet Oğuz Çavdar, İsmail Demirağ |
| 2 | İsmail Demirağ | Ahmet Oğuz Çavdar | Tuğba Turan, Lara Demiralp, Nisa Çetin |
| 3 | Ahmet Oğuz Çavdar | İsmail Demirağ | Lara Demiralp, Nisa Çetin, Tuğba Turan |
| 4 | Nisa Çetin | Lara Demiralp | Ahmet Oğuz Çavdar, Tuğba Turan, İsmail Demirağ |

| Sprint | Tamamlanan çalışmalar |
| --- | --- |
| 1 | Günlük menü verileri ve ilk menü ekranı hazırlandı. Porsiyon ve stok takibi eklendi. |
| 2 | Günlük ve aylık menü, mobil uyumlu gezinme, profil ve rezervasyon akışı geliştirildi. Saat aralığı, kapasite ve teslim yöntemi seçimleri eklendi. |
| 3 | Sipariş geçmişi, kategori ve alerjen filtreleri, durum takibi, personel işlemleri, rol ve kapasite yönetimi, haftalık raporlar ve anlık iptal takibi tamamlandı. |
| 4 | Favori bildirimleri, duyurular, kampüs kartı ve şifre sıfırlama simülasyonları eklendi. Otomatik kontroller GitHub Actions’a bağlandı. |

## Proje kurulumu

Git, Python 3 ve ES modüllerini destekleyen güncel bir tarayıcı yeterlidir. Aşağıdaki komutlar kararlı sürümü indirir ve yalnızca yerel bilgisayarda çalıştırır.

```powershell
git clone --branch v1.0.0 https://github.com/gece-kuslari-grup5/kampus-yemek-siparis.git
cd kampus-yemek-siparis
python -m http.server 8013 --bind localhost
```

Tarayıcıda [Kampüs Yemek’i açın](http://localhost:8013/). Sunucuyu durdurmak için terminalde **Ctrl+C** tuşlarına basın. Portu komuttaki `8013` değeri belirler. Aynı kayıtları görmek için sekmelerde aynı adresi ve portu kullanın.

### Bağımlılıklar ve testler

Statik uygulama ve temel kontroller paket kurulumu gerektirmez. Depodaki ek geliştirme araçları için Node.js 22 ve pnpm 10.34.3 ile proje kökünde `pnpm install --frozen-lockfile` çalıştırılabilir.

Otomatik kontrolleri Node.js 22 ile ikinci bir terminalde, proje kökünden başlatın.

```powershell
npm run check
```

`npm test` ve `node scripts/check.mjs` aynı kontrolleri çalıştırır. Teslim akışını denemek için bir sekmede öğrenci olarak rezervasyon oluşturun. İkinci sekmede Mert Kaya hesabıyla aynı numarayı bulup **Teslim Edildi** işlemini onaylayın. Öğrencinin **Geçmiş Siparişlerim** bölümünde güncel durumu kontrol edin.
