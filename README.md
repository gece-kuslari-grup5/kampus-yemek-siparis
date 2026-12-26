# Kampüs Yemek Sipariş Sistemi · Geliştirici rehberi

[`develop`](https://github.com/gece-kuslari-grup5/kampus-yemek-siparis/tree/develop) dalı, ekip geliştirmelerinin birlikte denendiği sürümdür. Kararlı sürümün kullanıcı özellikleri ve Scrum görev dağılımı için [main dalındaki proje tanıtımına](https://github.com/gece-kuslari-grup5/kampus-yemek-siparis/blob/main/README.md) bakın.

## Geliştirme ortamının kurulumu

Git, Python 3 ve ES modüllerini destekleyen bir tarayıcı kullanın. Otomatik kontroller için Node.js 22 gerekir. Yeni bir çalışma kopyası oluşturmak için aşağıdaki komutları çalıştırın.

```powershell
git clone --branch develop https://github.com/gece-kuslari-grup5/kampus-yemek-siparis.git
cd kampus-yemek-siparis
python -m http.server 8013 --bind localhost
```

Mevcut bir kopyada proje kökünden yalnızca son komutu çalıştırın. [Yerel uygulamayı açın](http://localhost:8013/). Python sunucusunu **Ctrl+C** ile durdurabilirsiniz.

Portu sunucu komutu belirler. İki sekme arasında veri paylaşımı için aynı tarayıcı profilini, adresi ve portu kullanın. Örneğin `localhost:8000` ve `localhost:8013` ayrı depolama alanlarına sahiptir. Daha önceki kayıtları görmek için onları oluşturduğunuz adrese dönün.

### Bağımlılıklar ve araçlar

Statik uygulamayı çalıştırmak ve `scripts/check.mjs` kontrollerini yürütmek için paket kurulumu gerekmez. Ek geliştirme araçlarını kuracaksanız [`.mise.toml`](.mise.toml) içindeki Node.js 22 ve pnpm 10.34.3 sürümlerini kullanın.

```powershell
pnpm install --frozen-lockfile
```

[`package.json`](package.json) içinde Vite, React, Tailwind CSS ve TypeScript paketleri de tanımlıdır. Mevcut `index.html`, `style.css` dosyasını ve `script.js` ES modülünü doğrudan yükler. Yukarıdaki çalıştırma komutu bu giriş noktasını kullanır.

## Kullanılan teknolojiler ve kaynak kodu

| Katman | Dosyalar ve sorumluluklar |
| --- | --- |
| Arayüz | `index.html`, `style.css`, `script.js` ve `src/ui.js` HTML, CSS ve DOM API’leriyle gezinmeyi, ekranları ve olayları yönetir. |
| Menü | `src/menu-data.js` günlük menüyü, kategorileri ve örnek alerjenleri üretir. `script.js` günlük ve aylık görünümleri filtreler. |
| Rezervasyon | `features.js` İstanbul saatini, uygunluk kontrollerini, eski kayıtların uyarlanmasını, rezervasyon formunu ve profili yönetir. |
| Personel ve yönetim | `management.js` durum geçişlerini, rol ve kapasite formlarını, haftalık raporları içerir. |
| Yerel kayıtlar | `store.js` demo kullanıcılarını ve varsayılan ayarları tanımlar. Web Storage API ile kalıcılık, desteklenen tarayıcılarda Web Locks API ile yazma işlemlerinin sıralanmasını sağlar. |
| Ek modüller | `notifications.js`, `announcements.js`, `wallet.js` ve `password-reset.js` favori bildirimlerini, duyuruları, kart işlemlerini ve şifre sıfırlamayı yönetir. |

### Veri paylaşımı

`sessionStorage` içindeki `kys_account` yalnızca ilgili sekmenin hesap seçimini tutar. Aşağıdaki anahtarlar `localStorage` içinde ortaktır.

| Anahtarlar | İçerik |
| --- | --- |
| `kys_users`, `kys_settings` | Kullanıcı rolleri, hizmet günleri, rezervasyon aralığı ve kapasite sınırları |
| `kys_reservations` | Öğrenci, tarih, yemekler, saat aralığı, teslim yöntemi, durum ve işlem zamanları |
| `kys_announcements` | Duyurular ve yayın durumları |
| `kys_favorites`, `kys_fav_snapshots`, `kys_notifications` | Favoriler, son bilinen menü ve stok durumu, kullanıcı bildirimleri |
| `kys_wallets` | Kullanıcı bakiyeleri ve işlem geçmişi |
| `kys_passwords`, `kys_password_resets` | Demo şifreleri için özetler ve sıfırlama sürecine ait kayıtlar |

`writeLocal` aynı sekmede `kys-change` olayını yayımlar. Diğer sekmeler tarayıcının `storage` olayını dinler. Rezervasyon güncellemelerinde `updateRecords` üzerinden güncel kayıtları okuyun ve işlem öncesi rol ile durum kontrollerini tekrarlayın.

## Sprint bazlı tamamlanan çalışmalar

| Sprint | Çalışmalar | İlgili kayıtlar |
| --- | --- | --- |
| 1 | Günlük menü verileri, ilk menü ekranı, porsiyon ve stok kontrolü | US-01, US-02, US-03 · `0461c63`, `2a09dd9`, `636e239` |
| 2 | Günlük ve aylık görünüm, mobil tasarım, rezervasyon formu, teslim aralığı ve yöntemi, profil | `98c3e14`, `be801a6`, `9384852` |
| 3 | Geçmiş siparişler ve durum takibi (KYS-19, KYS-13), alerjen ve kategori filtreleri (KYS-21, KYS-20), personel ve yönetici ekranları (KYS-14, KYS-15), haftalık raporlar ve anlık iptaller (KYS-22, KYS-23) | `1289698` |
| 4 | Favori bildirimleri, duyurular, otomatik kontroller, kampüs kartı ve şifre sıfırlama | KYS-17, KYS-25, KYS-43, US-11, US-19 |

## Güncel geliştirmeler

[`8358b68..00cb132` karşılaştırması](https://github.com/gece-kuslari-grup5/kampus-yemek-siparis/compare/8358b68...00cb132) son yerel güncellemede alınan 15 commit’i ve 26 değişen dosyayı kapsar. `00cb132` ile `main` dalındaki `v1.0.0` sürümünün uygulama dosyaları aynıdır.

### Yeni ve iyileştirilen özellikler

| Commit | Değişiklik ve ilgili dosyalar |
| --- | --- |
| `1289698` | `store.js`, `management.js` ve `src/ui.js` eklendi. Menü, profil ve rezervasyon akışları `features.js`, `script.js`, `src/menu-data.js`, `index.html` ve `style.css` içinde ortak kayıtlara bağlandı. Sprint 3 kullanımı README’ye eklendi. |
| `4a6d23b` | `notifications.js` favori yemeklerin menüye girmesini ve stok değişikliklerini izler. `announcements.js` yöneticinin duyuru oluşturmasını, düzenlemesini ve yayından kaldırmasını sağlar. Arayüz bağlantıları `script.js`, `index.html`, `management.js` ve `style.css` içinde kuruldu. |
| `4a6d23b`, `d6d94ee` | `scripts/check.mjs`, `package.json` komutları ve `.github/workflows/check.yml` ile KYS-43 kontrolleri eklendi. Çalıştırma adımları README’de belgelendi. |
| `b2ac471` | `wallet.js` ile kampüs kartına örnek bakiye yükleme ve işlem geçmişi eklendi. `features.js`, `index.html`, `script.js` ve `style.css` profil ve üst menü entegrasyonunu sağlar. |
| `aa0c5ed` | `password-reset.js`, `features.js` ve `style.css` ile profil üzerinden şifre sıfırlama eklendi. Altı haneli demo kodu 10 dakika geçerlidir. Yeniden gönderme için 30 saniye beklenir ve en fazla beş hatalı denemeye izin verilir. |
| `557167a`, `0d7e49b` | `vite.config.ts` ve `.figma/make/` altındaki eski araç dosyaları kaldırıldı. |

Bu aralıktaki diğer sekiz commit, #15, #17, #18, #20, #21, #24, #25 ve #26 numaralı pull request’lerin birleştirme kayıtlarıdır.

### Düzeltilen hatalar

Sprint 2’de `be801a6` ile menü ve rezervasyon içeriğinin yüklenmesi düzeltildi. `9384852` ile rezervasyon ve profil işlevleri düzeltildi, tamamlayıcı ürünlerin görünümü güncellendi. Bu alanlarda değişiklik yaparken aylık menüden günlük menüye geçişi ve profil üzerinden düzenlemeyi birlikte sınayın.

## Test süreçleri ve komutları

Proje kökünde aşağıdaki eşdeğer komutlardan birini çalıştırın.

```powershell
npm run check
npm test
node scripts/check.mjs
```

[Kontrol betiği](scripts/check.mjs) Git çakışma işaretlerini, JSON dosyalarını, JavaScript sözdizimini, HTML kimliklerini ve bağlantılarını, CSS bloklarını ve ES modülü içe/dışa aktarımlarını denetler. Bellek içi işlev testleri veri deposunu, menüyü, duyuruları ve favori bildirimlerini kapsar.

[GitHub Actions](.github/workflows/check.yml) aynı betiği Node.js 22 ile çalıştırır. Tetikleyiciler `main`, `develop` ve `feature/**` dallarına yapılan push işlemleri ile `main` veya `develop` hedefli pull request’lerdir.

### Tarayıcıda işlevsel doğrulama

Aynı localhost adresini iki sekmede açın. **Demo hesap** listesinden öğrenci olarak Ece Akın veya Deniz Yılmaz’ı, personel olarak Mert Kaya’yı, yönetici olarak Selin Demir’i seçin.

| Senaryo | Adımlar ve beklenen sonuç |
| --- | --- |
| Menü ve filtreler | Aylık menüden bir günü açın. İçecek kategorisinde süt ürünlerini hariç tutunca Ayran gizlenir. Filtreleri temizleyince tekrar görünür. |
| Rezervasyon ve teslim | Açık bir günde öğrenci hesabıyla rezervasyon oluşturun, teslim yöntemini düzenleyin. Personel aynı numarayı bulup teslimi onayladığında kayıt öğrencinin geçmişine geçer. |
| İptal ve kapasite | İkinci öğrenciyle rezervasyon oluşturup süresi dolmadan iptal edin. Personelin iptal sayısı artar. Günlük ve saatlik kapasite geri gelir. Kayıt öğrencinin günlük işlem sınırına sayılır. |
| Roller ve sınırlar | Yöneticiyle bir saatin kapasitesini 1, günlük toplamı 2 yapın. İlk kayıt o saati, farklı saatteki ikinci kayıt günü doldurur. Deneme sonunda başlangıç ayarlarını geri yükleyin. |
| Haftalık rapor | Aynı hafta bir teslim, bir teslim alınmayan kayıt ve bir iptal için No-Show oranı %50 olmalıdır. Yalnızca teslim edilen ve alınmayan kayıtlar paydaya girer. Payda sıfırsa oran %0 gösterilir. |
| Favori ve duyuru | Menüde bir yemeği yıldızlayıp bildirim panelini açın. Yönetici sekmesinde aktif duyuru ekleyin ve öğrenci menüsünde göründüğünü kontrol edin. |
| Kart ve şifre | Demo bakiyesi yükleyin, işlem geçmişini ve yenileme sonrası bakiyeyi kontrol edin. Profildeki simülasyon e-postasından kodu alıp şifre sıfırlamayı tamamlayın. |

## Git dal yapısı ve geliştirme iş akışı

- `main` kararlı sürümü, `develop` bütünleşik geliştirme sürümünü barındırır.
- Yeni bir iş için çalışma ağacını kontrol edin. Yerel değişikliklerinizi koruduktan sonra güncel `develop` üzerinden bir `feature/*` dalı açın.
- Değişiklikleri otomatik kontroller ve ilgili tarayıcı senaryolarıyla sınayın. Özellik dalından `develop` hedefine pull request açın. Kararlı sürüm için `develop` ve `main` farkını ayrıca inceleyin.

```powershell
git status --short --branch
git fetch origin --prune
git switch develop
git pull --ff-only origin develop
git switch -c feature/ornek-gorev
```

## Bilinen sınırlamalar

- Demo hesapları ve veriler aynı tarayıcı profiliyle sınırlıdır. Kart işlemleri ve e-posta teslimi simüle edilir.
- Varsayılan rezervasyon penceresi İstanbul saatine göre bugün ve yarındır. Hafta sonları kapalıdır. Tüm aralıklar sona erdiğinde rezervasyon düğmesi devre dışı kalır.
- Eski kayıtlarda iptal zamanı bulunmuyorsa personel ekranında **Kayıt yok** görünür. Süresi geçen bir kaydı personel sonuçlandırana kadar teslim bilgisi kesinleşmez.
- Alerjen etiketleri örnek veridir. Alerjen filtresi etkin olduğunda içerik bilgisi eksik yemekler gizlenir.
