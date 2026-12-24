<div align="center">

<img src="docs/logo.png" width="96" alt="Простор" />

# Простор

### Бесконечная доска для планов и идей

[Сайт](https://bigdevwhale.github.io/stillcraft/apps/expanse/) · [Скачать APK](https://github.com/bigdevwhale/expanse/releases/latest/download/Expanse.apk) · [Для компьютера](https://github.com/bigdevwhale/expanse/releases/latest/download/Expanse.html) · [English](README.md) · [Изменения](CHANGELOG.md)

</div>

Простор – это большой лист без краёв. На нём можно раскладывать карточки, рисовать, соединять мысли стрелками, добавлять фото и голосовые заметки. За листом нарисовано место: зимний сад, мансарда, кафе или терраса. Пока вы работаете, его почти не видно, а когда захочется отдохнуть, можно убрать доску и посмотреть вдаль.

Без рекламы и без аккаунта, доски хранятся на вашем устройстве. Нужен Android 10 или новее либо Chrome на компьютере.

<p align="center">
<img src="docs/screenshots/1-home.png" width="160" alt="Главная">
<img src="docs/screenshots/2-plan.png" width="160" alt="План">
<img src="docs/screenshots/3-ideas.png" width="160" alt="Идеи">
<img src="docs/screenshots/4-list.png" width="160" alt="Те же карточки списком">
<img src="docs/screenshots/5-evening.png" width="160" alt="Вечер">
<img src="docs/screenshots/6-place.png" width="160" alt="Место без доски">
</p>

## Что внутри

- **Доска, колонки и список.** Одни и те же карточки в трёх видах. Есть отметки о готовности, сроки, чек-листы и календарь.
- **Рисование и связи.** Перо, фигуры, текст, стрелки и кадры. Передвинете карточку – стрелка потянется за ней.
- **Доски внутри досок.** Карточка может открывать другую доску. В библиотеке есть папки, поиск, шаблоны и корзина.
- **Фото, PDF и голос.** Откройте PDF и пишите прямо поверх страниц, сделайте снимок или запишите голосовую заметку.
- **Сохранение.** Доску можно сохранить в PNG, PDF, SVG или копией, а всю библиотеку – одним архивом.
- **Лампы.** Готовые карточки зажигают в комнате лампы, а законченные доски открывают новые места. Очков, серий и напоминаний нет.
- **Общая доска дома.** Компьютер открывает доску по Wi-Fi, телефоны подключаются по ссылке. Для этого нужен сервер на Python, о нём ниже.

Доски лежат только на вашем устройстве, поэтому время от времени сохраняйте архив: «Мои доски → Скачать архив».

## На компьютере

Скачайте [Expanse.html](https://github.com/bigdevwhale/expanse/releases/latest/download/Expanse.html) и откройте в Chrome. Чтобы открывать PDF и делиться досками по Wi-Fi, понадобится Python 3.12:

```bash
git clone https://github.com/bigdevwhale/expanse.git
cd expanse
python -m pip install -r requirements.txt
python start.py          # с ключом --lan доской можно поделиться в домашней сети
```

Обо всех возможностях и ограничениях рассказано в [подробном руководстве](docs/GUIDE.ru.md).

## Сборка для Android

Нужны JDK 17 или 21 (подойдёт JBR из Android Studio) и Android SDK 36.

```bash
cd expanse/android
./gradlew assembleDebug
```

[Конфиденциальность](PRIVACY.md) · Об ошибках и идеях пишите в [issues](https://github.com/bigdevwhale/expanse/issues). Простор входит в [Stillcraft](https://bigdevwhale.github.io/stillcraft/). Лицензия MIT, картинки нарисовала нейросеть. Шрифты Forum и Onest распространяются по лицензии SIL Open Font License, она лежит в `design/fonts`.
