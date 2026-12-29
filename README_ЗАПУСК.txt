ГОНКА — версия 2
=====================

КАК ЗАПУСТИТЬ
Дважды щёлкните файл index.html. Игра откроется в браузере (лучше Chrome или Edge).
Ничего устанавливать не нужно, интернет не нужен.

УПРАВЛЕНИЕ
W — газ, S — тормоз и задний ход, A / D — повороты,
Left Shift — нитро (после использования перезаряжается),
Пробел — ручник: резкий занос (дрифт). Занос бывает и сам, если на скорости
резко повернуть с газом. За дрифт начисляются очки и бонусные деньги.
C — сменить камеру (от первого лица → близкая → от третьего лица),
Esc — пауза.

ПРОГРЕСС
Деньги, машины, трассы, цвета и прокачка сохраняются в браузере сами.
Сбросить всё можно в «Настройки» → «Сбросить прогресс».
Прогресс хранится отдельно в каждом браузере (Chrome и Edge — разные сохранения).

ЧТО ГДЕ ЛЕЖИТ
index.html          — игра (открывать её)
data\cars.js        — список машин: названия, цены, характеристики, файлы моделей
data\tracks.js      — трассы и локации: размеры, цены, награды, цвета, что стоит вокруг
data\assets.js      — логотип, иконки, музыка, превью трасс
assets\cars\        — модели машин (.glb). Сейчас в игре файлы n01…n15 и 16_Concept_Car.glb.
                      Старые модели (01_…15_) лежат там же, игра их больше не использует.
assets\textures\     — текстуры земли, асфальта, коры, скал и т.д. (Poly Haven, CC0)
assets\sky\          — панорамы неба: день, ночь, дождь (Poly Haven, CC0)
assets\embedded\     — копии всех файлов для запуска двойным щелчком
update_models.bat   — обновляет assets\embedded после замены моделей, текстур или неба
src\                — исходный код игры (для программиста)
build\              — сборка исходного кода в game.js (для программиста, нужен Node.js)

КАК ЗАМЕНИТЬ МОДЕЛЬ МАШИНЫ
1. Положите новый .glb в assets\cars\ (можно с тем же именем, поверх старого).
2. Если имя другое — впишите его в data\cars.js (строки body и wheels).
   Если модель в стандартных осях glTF (верх Y, перед по Z), поставьте axes: "y-up,+z-forward".
3. Дважды щёлкните update_models.bat.
4. Обновите страницу игры (F5).
Кузов перекрашивается через материал номер paintMaterial (сейчас 0 — первый материал)
или через paintName — начало имени материала краски (например "^Paint 1").
Колёса: отдельные объекты с именами Tire_/Rim_/Hub_/Spoke_ (как в присланных моделях)
или любые 4 объекта с «wheel» в имени.

КАК ДОБАВИТЬ МОДЕЛЬ ТРАССЫ, НЕБО, ИКОНКИ, МУЗЫКУ
Трасса: в data\tracks.js у нужной трассы впишите model: "assets/tracks/имя.glb",
затем запустите update_models.bat. Дорога в модели должна идти по линии трассы.
Небо, иконки, музыка, превью, логотип: впишите пути в data\tracks.js и data\assets.js.
Важно: картинки неба и музыка браузер загружает только если игра открыта через
локальный сервер (адрес http://localhost...), а не двойным щелчком. Это подскажет программист.

ОТКУДА ТЕКСТУРЫ И НЕБО
Все текстуры и панорамы неба взяты с сайта polyhaven.com. Лицензия CC0:
их можно бесплатно использовать в любых проектах, даже в платных, без указания автора.
Чтобы заменить текстуру, положите файл с тем же именем в assets\textures или assets\sky
и запустите update_models.bat.


АВТОРЫ МОДЕЛЕЙ МАШИН (лицензия CC BY 4.0, https://creativecommons.org/licenses/by/4.0/)
Модели изменены: уменьшено число треугольников и размер текстур, убраны номера, эмблемы и тени.
  Kestrel R: "Milano '95", автор Daniel Zhabotinsky, https://sketchfab.com/3d-models/122a22d210234596ad23623588d0d166
  Orbis R: "Ace '11", автор Daniel Zhabotinsky, https://sketchfab.com/3d-models/055ff8a21b8d4d279debca089e2fafcd
  Tundra STX: "Asti Stradale '89", автор Daniel Zhabotinsky, https://sketchfab.com/3d-models/97b15b067111443ebe05840137b49c65
  Zephyr 37: "Generic Coupe "Azura"", автор mk2design, https://sketchfab.com/3d-models/2e1a3699de7e4f688d328dc005ef1aac
  Raptor GT: "JDM Sport '99", автор Daniel Zhabotinsky, https://sketchfab.com/3d-models/6dd4ae19c454414d9eed2bc524515d78
  Vandal C4: "Phoenix 455 '71", автор Daniel Zhabotinsky, https://sketchfab.com/3d-models/955edc733c6d44fabc0ad7c246a15896
  Stinger Z8: "NFR '90", автор Daniel Zhabotinsky, https://sketchfab.com/3d-models/776078e51fbe4ec9addbe45ba13e1aad
  Falke RS: "Generic Sport Coupé Car", автор Márcio Meireles, https://sketchfab.com/3d-models/820a13c4831c41959ce75e6c2014e882
  Ronin GT-X: "ZX-R", автор Render Blue, https://sketchfab.com/3d-models/8367a42e1e064740bcd4d17b37149e55
  Corsa P8: "Generic Supercar "Cheetah"", автор mk2design, https://sketchfab.com/3d-models/f5420af7b30c4e8c874be33cc58724f2
  Toro SV: "Tokii Abyss GT.7 V12", автор Nyx421, https://sketchfab.com/3d-models/c399568541104e0e903cf138b1e24908
  Fulmine 76: "Fictional supercar - V12 Goblin", автор ollitei, https://sketchfab.com/3d-models/0a20e49ad5774d778567cb5c3f345786
  Atlas Hyper: "S15 Hypercar", автор Dev365TH, https://sketchfab.com/3d-models/77f770807f544f9ab3d9bb241e16b15e
  Aurora X: "CFS-6", автор Zandora_Design, https://sketchfab.com/3d-models/98a05571096f4abb875fb116ace9cd96
  Nova Concept: "Car Concept", Eric Chadwick / Darmstadt Graphics Group, https://github.com/KhronosGroup/glTF-Sample-Assets
Авторы также указаны в игре: Настройки.
