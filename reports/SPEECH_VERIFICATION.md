# Test japońskiej syntezy mowy

Głosy Windows → nagranie → lokalny Whisper large-v3-turbo → porównanie odczytanych głosek.

Zakres: głoski i zrozumiałość. **Nie sprawdzono akcentu tonalnego** (np. różnicy między „hashi” most i pałeczki) ani naturalności. Do tego potrzebny jest słuchacz znający japoński albo słownik akcentów.

| Głos | Zgodna wymowa | Ten sam tekst, czytanie nierozstrzygnięte | Usłyszane inaczej |
|---|---|---|---|
| Ayumi | 9 | 2 | 1 |
| Haruka | 9 | 2 | 1 |
| Ichiro | 9 | 2 | 1 |

| Głos | Próba | Tekst | Co usłyszał Whisper | Wynik |
|---|---|---|---|---|
| Ayumi | homonym-kiru-cut | 野菜を切ります。 | 野菜を切ります | zgodne |
| Ayumi | homonym-kiru-wear | セーターを着ます。 | セーターを置きます。 | **usłyszane inaczej**: せえたあおおきます |
| Ayumi | homonym-kumo-cloud | 空に白い雲があります。 | 空に白い雲があります | zgodne |
| Ayumi | homonym-kumo-spider | 部屋に蜘蛛がいます。 | 部屋にクモがいます。 | zgodne |
| Ayumi | long-vowel | おばあさんと住んでいます。 | おばあさんと住んでいます。 | zgodne |
| Ayumi | reading-nan | これは何ですか。 | これは何ですか | ten sam tekst, czytanie kanji nierozstrzygnięte |
| Ayumi | sokuon | 切符を買ってください。 | 切符を買ってください | zgodne |
| Ayumi | t1-grammar-e | 日本へ行きます。 | 日本へ行きます。 | ten sam tekst, czytanie kanji nierozstrzygnięte |
| Ayumi | t1-s0001-kana | わたしはがくせいです。 | 私は学生です。 | zgodne |
| Ayumi | t1-s0001 | 私は学生です。 | 私は学生です。 | zgodne |
| Ayumi | t1-s0023-kana | でんきをけしてください。 | 電気を消してください。 | zgodne |
| Ayumi | t1-s0023 | 電気を消してください。 | 電気を消してください。 | zgodne |
| Haruka | homonym-kiru-cut | 野菜を切ります。 | 野菜を切ります。 | zgodne |
| Haruka | homonym-kiru-wear | セーターを着ます。 | セーターを置きます。 | **usłyszane inaczej**: せえたあおおきます |
| Haruka | homonym-kumo-cloud | 空に白い雲があります。 | 空に白い雲があります。 | zgodne |
| Haruka | homonym-kumo-spider | 部屋に蜘蛛がいます。 | 部屋にクモがいます。 | zgodne |
| Haruka | long-vowel | おばあさんと住んでいます。 | おばあさんと住んでいます。 | zgodne |
| Haruka | reading-nan | これは何ですか。 | これは何ですか。 | ten sam tekst, czytanie kanji nierozstrzygnięte |
| Haruka | sokuon | 切符を買ってください。 | 切符を買ってください。 | zgodne |
| Haruka | t1-grammar-e | 日本へ行きます。 | 日本へ行きます。 | ten sam tekst, czytanie kanji nierozstrzygnięte |
| Haruka | t1-s0001-kana | わたしはがくせいです。 | 私は学生です。 | zgodne |
| Haruka | t1-s0001 | 私は学生です。 | 私は学生です。 | zgodne |
| Haruka | t1-s0023-kana | でんきをけしてください。 | 電気を消してください。 | zgodne |
| Haruka | t1-s0023 | 電気を消してください。 | 電気を消してください。 | zgodne |
| Ichiro | homonym-kiru-cut | 野菜を切ります。 | 野菜を切ります | zgodne |
| Ichiro | homonym-kiru-wear | セーターを着ます。 | セーターを置きます。 | **usłyszane inaczej**: せえたあおおきます |
| Ichiro | homonym-kumo-cloud | 空に白い雲があります。 | 空に白い雲があります。 | zgodne |
| Ichiro | homonym-kumo-spider | 部屋に蜘蛛がいます。 | 部屋にクモがいます。 | zgodne |
| Ichiro | long-vowel | おばあさんと住んでいます。 | おばあさんと住んでいます。 | zgodne |
| Ichiro | reading-nan | これは何ですか。 | これは何ですか? | ten sam tekst, czytanie kanji nierozstrzygnięte |
| Ichiro | sokuon | 切符を買ってください。 | 切符を買ってください。 | zgodne |
| Ichiro | t1-grammar-e | 日本へ行きます。 | 日本へ行きます。 | ten sam tekst, czytanie kanji nierozstrzygnięte |
| Ichiro | t1-s0001-kana | わたしはがくせいです。 | 私は学生です。 | zgodne |
| Ichiro | t1-s0001 | 私は学生です。 | 私は学生です。 | zgodne |
| Ichiro | t1-s0023-kana | でんきをけしてください。 | 電気を消してください。 | zgodne |
| Ichiro | t1-s0023 | 電気を消してください。 | 電気を消してください。 | zgodne |
