// KI-Assistent in anderen Sprachen: Worum geht eine Frage, welcher Zeitraum ist gemeint und geht es um
// die Einträge einer anderen Person? Deutsch steht in ki.js, hier kommt die Sprache der Oberfläche dazu.
// Welche Daten ein Konto sehen darf, ändert sich dadurch nicht: Gelesen wird immer nur das Eigene.
'use strict';

// Wortanfang für Sprachen mit Leerzeichen. Japanisch und Chinesisch brauchen keine Wortgrenzen.
const W = list => new RegExp(`(?<![\\p{L}])(?:${list})`, 'u');
const C = list => new RegExp(list, 'u');

const WORDS = {
  en: {
    kalender: W('appointment|calendar|public holiday|meeting|event|when (?:is|do|does|am|are|will|have)'),
    aufgaben: W('tasks?(?!\\p{L})|to-?dos?|overdue|due(?!\\p{L})|deadline|kanban|should i do'),
    arbeitszeit: W('working (?:hours|time)|work(?:ed)?(?!\\p{L})|overtime|time account|hours balance|clock(?:ed)? (?:in|out)|leave days?'),
    finanzen: W('financ|money|spen[dt]|expenses?|income|balance|budget|sav(?:e|ed|ings?)(?!\\p{L})|savings goal|euros?|rent(?!\\p{L})|salary') ,
    abos: W('subscri|cancel|contracts?'),
    haushalt: W('household|chores?(?!\\p{L})|cleaning (?:plan|schedule|is|are)|(?:to|should i|do i need to) clean|trash|vacuum'), fahrzeug: W('vehicle|(?:my )?car(?!\\p{L})|fuel|refuel|mileage|mot(?!\\p{L})|vehicle inspection|fuel consumption'),
    countdown: W('countdown|birthday|(?:days|long)(?: is it| left)? (?:until|till)|anniversary'),
    notizen: W('notes?(?!\\p{L})|noted|wrote down|written down'),
    reisen: W('trips?(?!\\p{L})|travel|vacation|holidays?(?!\\p{L})|packing'),
    pakete: W('parcels?|packages?(?!\\p{L})|deliver|shipment|orders?(?!\\p{L})'),
    kueche: W('kitchen|cook|food|eat(?!\\p{L})|recipe|pantry|ingredient|dish|fridge|meal|shopping list|dinner|lunch'),
    gewohnheiten: W('habits?|streak|routine'),
    schule: W('grades?|marks?(?!\\p{L})|school|timetable|lessons?|class(?:es)?(?!\\p{L})|exams?|average'),
    berichtsheft: W('report book|training (?:log|record)|apprenticeship record'),
    merkliste: W('watch ?list|reading list|movies?|films?(?!\\p{L})|series|books?(?!\\p{L})'),
    fokus: W('focus|pomodoro|concentrat|study time'),
    lesezeichen: W('bookmarks?|links?(?!\\p{L})'),
    ablage: W('clipboard|snippets?|stash'),
    bewerbung: W('job application|application kit|my application|r[ée]sum[ée]|cv(?!\\p{L})|cover letter'),
    wochenbericht: W('news|headlines?|weekly report|what happened'),
    lernen: W('c#|csharp|flash ?cards?'),
    tippen: W('typing|wpm|words per minute'),
    spiele: W('snake|high ?score'),
    outfits: W('outfits?|wear(?!\\p{L})|clothes|clothing'),
    monitor: W('monitor|online|offline|reachable|certificate|outage|services?'),
    docker: W('docker|containers?'),
    wartung: W('updates?|upgrades?|backups?|reboot|restart|maintenance|disk space|storage|server'),
    system: W('server load|memory|ram(?!\\p{L})|cpu|processor|disk space|server'),
    pihole: W('pi-?hole|ad ?block|ads(?!\\p{L})|dns|blocked'),
    geraete: W('devices?|home network|wi-?fi|network'),
    protokoll: W('log ?ins?|sign(?:ed)?[ -]?ins?|logged|locked|attacks?|failed attempts?')
  },
  fr: {
    kalender: W('rendez-vous|agenda|calendrier|jour férié|réunion|événement|quand '),
    aufgaben: W('tâche|à faire|en retard|échéance|dois-je faire|faire en premier|dois-je commencer|devrais-je (?:faire|commencer)'),
    arbeitszeit: W('temps de travail|heures? (?:sup|de travail)|travaill|compte d\'heures|pointage|pointé'),
    finanzen: W('financ|argent|dépens|revenus?|solde|budget|économis|épargne|euros?|loyer|salaire'),
    abos: W('abonnement|résili|contrat'),
    haushalt: W('ménage(?!\\p{L})|corvées?|nettoy|poubelles?|aspirateur'), fahrzeug: W('véhicule|voiture|carburant|le plein|plein d.essence|contrôle technique|kilométrage'),
    countdown: W('compte à rebours|anniversaire|(?:jours|temps) (?:avant|jusqu)'),
    notizen: W('notes?(?!\\p{L})|noté'),
    reisen: W('voyage|vacances|séjour|valise|bagages'),
    pakete: W('colis|livraison|envoi|commande'),
    kueche: W('cuisin|manger|recette|réserves?|ingrédient|plats?(?!\\p{L})|menus?(?!\\p{L})|frigo|repas|liste de courses|dîner|déjeuner'),
    gewohnheiten: W('habitude|routine|série en cours'),
    schule: W('notes? (?:à l\'école|scolaires?)|mes notes|moyenne|école|emploi du temps|cours(?!\\p{L})|examen|contrôle'),
    berichtsheft: W('rapport de formation|carnet(?!\\p{L})|cahier de formation'),
    merkliste: W('liste (?:à voir|de lecture|de suivi)|films?(?!\\p{L})|séries?(?!\\p{L})|livres?(?!\\p{L})'),
    fokus: W('concentration|focus|pomodoro|temps d\'étude'),
    lesezeichen: W('favoris|marque-pages?|signets?|liens?(?!\\p{L})'),
    ablage: W('presse-papiers|extraits?'),
    bewerbung: W('candidature|cv(?!\\p{L})|lettre de motivation|postul'),
    wochenbericht: W('actualités|nouvelles|infos?(?!\\p{L})|bilan de la semaine|passé'),
    lernen: W('c#|csharp|cartes? (?:mémo|d\'apprentissage)'),
    tippen: W('dactylo|vitesse de frappe|mots par minute|frappe'),
    spiele: W('snake|meilleur score|record'),
    outfits: W('tenues?|habill|vêtements?|porter'),
    monitor: W('moniteur|surveillance|en ligne|hors ligne|joignable|certificat|panne|services?'),
    docker: W('docker|conteneurs?'),
    wartung: W('mises? à jour|sauvegardes?|redémarr|maintenance|espace disque|stockage|serveur'),
    system: W('charge|mémoire|ram(?!\\p{L})|cpu|processeur|espace disque|serveur'),
    pihole: W('pi-?hole|bloqueur|publicités?|pubs?(?!\\p{L})|dns|bloqué'),
    geraete: W('appareils?|réseau|wi-?fi'),
    protokoll: W('connexions?|connecté|journal|bloqué|attaque|tentatives?')
  },
  es: {
    kalender: W('citas?(?!\\p{L})|calendario|festivo|feriado|reunión|evento|cuándo '),
    aufgaben: W('tareas?|pendientes?|vencid|fecha límite|debería hacer|hacer primero'),
    arbeitszeit: W('horas? (?:extra|trabajadas|de trabajo)|tiempo de trabajo|trabaj|saldo de horas|fich'),
    finanzen: W('finanz|dinero|gast|ingresos?|saldo|presupuesto|ahorr|euros?|alquiler|sueldo|salario'),
    abos: W('suscripci|cancelar|cancelaci|contratos?'),
    haushalt: W('hogar|tareas? domésticas?|limpiar|limpieza|basura|aspirador|pasar la aspiradora'), fahrzeug: W('vehículo|coche|carro|gasolina|repost|itv(?!\\p{L})|kilometraje'),
    countdown: W('cuenta atrás|cumpleaños|(?:días|cuánto) (?:faltan?|hasta|para)|aniversario'),
    notizen: W('notas?(?!\\p{L})|apunt|anotad'),
    reisen: W('viajes?|vacaciones|maleta|equipaje'),
    pakete: W('paquetes?|envíos?|entrega|pedidos?'),
    kueche: W('cocin|comida|comer|recetas?|despensa|ingrediente|platos?(?!\\p{L})|nevera|lista de la compra|cena|almuerzo|menú'),
    gewohnheiten: W('hábitos?|racha|rutina'),
    schule: W('mis notas|calificaci|media(?!\\p{L})|promedio|escuela|colegio|instituto|horario|clases?(?!\\p{L})|exámen|examen'),
    berichtsheft: W('cuaderno(?!\\p{L})|informe de formación|diario de formación'),
    merkliste: W('lista (?:de seguimiento|de lectura|de pendientes de ver)|películas?|series?(?!\\p{L})|libros?'),
    fokus: W('concentraci|enfoque|pomodoro|tiempo de estudio'),
    lesezeichen: W('marcador|enlaces?|favoritos'),
    ablage: W('portapapeles|fragmentos?'),
    bewerbung: W('solicitud|candidatura|currículum|cv(?!\\p{L})|carta de presentación'),
    wochenbericht: W('noticias|titulares|informe semanal|ha pasado|pasó'),
    lernen: W('c#|csharp|tarjetas? de estudio'),
    tippen: W('mecanograf|velocidad de escritura|palabras por minuto|teclear'),
    spiele: W('snake|récord|puntuación'),
    outfits: W('looks?(?!\\p{L})|ropa|ponerme|vestir|conjuntos?'),
    monitor: W('monitor|en línea|desconectad|caíd|accesible|certificado|servicios?'),
    docker: W('docker|contenedor'),
    wartung: W('actualizaci|copias? de seguridad|reinici|mantenimiento|espacio en disco|almacenamiento|servidor'),
    system: W('carga|memoria|ram(?!\\p{L})|cpu|procesador|espacio en disco|servidor'),
    pihole: W('pi-?hole|bloqueador|anuncios|publicidad|dns|bloquead'),
    geraete: W('dispositivos?|red(?: doméstica)?(?!\\p{L})|wi-?fi'),
    protokoll: W('inicios? de sesión|acceso|registro|bloquead|ataque|intentos?')
  },
  ja: {
    kalender: C('予定|カレンダー|祝日|約束|打ち合わせ|会議|いつ'), aufgaben: C('タスク|やること|すべき|期限|締め切り|かんばん'), arbeitszeit: C('勤務|労働時間|残業|打刻|働い|出勤|退勤'),
    finanzen: C('開支|お金|支出|出費|収入|残高|予算|貯金|貯蓄|ユーロ|€|家賃|給料|家計|使いまし|使った'), abos: C('サブスク|定期購読|解約|契約'), haushalt: C('家事|掃除|ゴミ出し|洗濯|水やり'), fahrzeug: C('車|ガソリン|給油|燃費|車検|走行距離'), countdown: C('カウントダウン|誕生日|あと何日|記念日'), notizen: C('メモ|ノート'),
    reisen: C('旅行|旅|持ち物|荷造り'), pakete: C('荷物|配送|小包|注文'), kueche: C('料理|レシピ|在庫|食材|献立|冷蔵庫|食事|買い物|ご飯|作れ'), gewohnheiten: C('習慣|ルーティン'),
    schule: C('成績|学校|時間割|授業|試験|テスト|平均'), berichtsheft: C('研修日誌|研修記録|報告書|実習記録'), merkliste: C('ウォッチリスト|映画|ドラマ|本を|読書'), fokus: C('集中|ポモドーロ|勉強時間'),
    lesezeichen: C('ブックマーク|リンク'), ablage: C('クリップボード|控え|スニペット'), bewerbung: C('応募|履歴書|志望'), wochenbericht: C('ニュース|週間レポート|何があった|出来事'),
    lernen: C('c#|csharp|フラッシュカード|単語カード'), tippen: C('タイピング|入力速度|wpm'), spiele: C('スネーク|ハイスコア'), outfits: C('コーデ|服'),
    monitor: C('監視|オンライン|オフライン|接続でき|証明書|障害|サービス'), docker: C('docker|コンテナ'), wartung: C('アップデート|更新|バックアップ|再起動|メンテナンス|空き容量|サーバー'),
    system: C('負荷|メモリ|ram|cpu|空き容量|サーバー'), pihole: C('pi-?hole|広告|dns|ブロック'), geraete: C('機器|デバイス|ネットワーク|wi-?fi'), protokoll: C('ログイン|サインイン|ログ|ロック|攻撃|失敗')
  },
  zh: {
    kalender: C('日程|日历|约会|节假日|节日|会议|安排|什么时候'), aufgaben: C('任务|待办|先做|该做|到期|逾期|截止|看板'), arbeitszeit: C('工时|工作时间|加班|打卡|上班|下班|工作了'),
    finanzen: C('财务|钱|支出|花费|花了|开销|开支|收入|余额|预算|存款|储蓄|欧元|€|房租|工资'), abos: C('订阅|取消|退订|合同'), haushalt: C('家务|打扫|清洁|倒垃圾|浇花'), fahrzeug: C('车辆|汽车|加油|油耗|年检|里程'), countdown: C('倒计时|生日|还有几天|还有多少天|纪念日'), notizen: C('笔记|记录'),
    reisen: C('旅行|旅游|出行|行李'), pakete: C('包裹|快递|订单'), kueche: C('做饭|做什么菜|食谱|菜谱|库存|食材|冰箱|购物清单|晚餐|午餐|吃'), gewohnheiten: C('习惯|打卡'),
    schule: C('成绩|分数|学校|课程表|上课|考试|平均'), berichtsheft: C('培训记录|实习记录|报告册'), merkliste: C('片单|书单|电影|剧集|电视剧|图书'), fokus: C('专注|番茄钟|学习时间'),
    lesezeichen: C('书签|链接'), ablage: C('剪贴板|片段'), bewerbung: C('求职|简历|申请信|应聘'), wochenbericht: C('新闻|头条|周报|发生了什么'),
    lernen: C('c#|csharp|记忆卡|卡片'), tippen: C('打字|wpm'), spiele: C('贪吃蛇|最高分'), outfits: C('穿搭|衣服|穿什么'),
    monitor: C('监控|在线|离线|证书|故障|服务(?!器)'), docker: C('docker|容器'), wartung: C('更新|升级|备份|重启|维护|磁盘空间|存储|服务器'),
    system: C('负载|内存|ram|cpu|处理器|磁盘空间|服务器'), pihole: C('pi-?hole|广告|dns|拦截'), geraete: C('设备|家庭网络|网络|wi-?fi'), protokoll: C('登录|日志|锁定|攻击|失败')
  }
};

// „Was steht an?“ und der Zeitraum dazu: [Überblick, nächste Woche, diese Woche]
const TIME = {
  en: [W('today|tonight|tomorrow|this week|next week|coming up|what(?:\'|’)?s (?:on|up|planned)|what is (?:on|planned)|overview|summar|important'), W('next week'), W('week')],
  fr: [W('aujourd\'hui|aujourd’hui|ce soir|demain|cette semaine|la semaine prochaine|à venir|prévu|aperçu|résumé|important'), W('semaine prochaine'), W('semaine')],
  es: [W('hoy|esta noche|mañana|esta semana|próxima semana|semana que viene|pendiente para|próximamente|resumen|importante'), W('próxima semana|semana que viene'), W('semana')],
  ja: [C('今日|今夜|明日|今週|来週|これから|まとめ|概要|重要'), C('来週'), C('週')],
  zh: [C('今天|今晚|明天|本周|这周|下周|接下来|概览|总结|重要'), C('下周|下个星期|下星期'), C('周|星期')]
};

// Einträge anderer: Hauptwörter, Selbstbezug, Nachfrage und Satzmuster. N steht für die Namen der anderen.
const OTHERS = {
  en: { noun: '(?:appointment|calendar|task|to-?do|note|entr|data|financ|expense|income|balance|budget|saving|subscription|list|working|overtime|timetable|grade|mark|report|application|bookmark|trip|parcel|countdown|habit|pantry|meal|schedule|plan|login|password|message|chat|tile)\\p{L}*',
    self: /(?<![\p{L}])(?:i|my|me|mine)(?![\p{L}])/iu, follow: /^\s*(?:and|also|what about)(?![\p{L}])|(?<![\p{L}])(?:his|her|hers|their|theirs|he|she|there)(?![\p{L}])/iu,
    sure: (N, X) => [`(?<![\\p{L}])${N}(?:['’]s|s['’])\\s+(?:\\p{L}+\\s+){0,2}?${X}`, `(?<![\\p{L}])${X}\\s+(?:of|from|for|belonging to)\\s+${N}(?![\\p{L}])`, `(?<![\\p{L}])(?:does|has|is)\\s+${N}(?![\\p{L}])[^.?!]{0,40}?(?:${X}|free|busy|doing|planned)`, `(?<![\\p{L}])what(?:\\s+\\p{L}+){0,3}\\s+(?:does|has|is)\\s+${N}(?![\\p{L}])`],
    maybe: (N, X) => [`(?<![\\p{L}])${N}\\s+${X}`, `(?<![\\p{L}])${X}\\s+(?:with|at)\\s+${N}(?![\\p{L}])`] },
  fr: { noun: '(?:rendez-vous|agenda|calendrier|tâches?|notes?|entrées?|données|finances|dépenses?|revenus?|solde|budget|épargne|abonnements?|listes?|heures|temps|horaires?|emploi du temps|rapport|candidature|favoris|voyages?|colis|habitudes?|repas|programme|connexions?|mot de passe|messages?|discussion|tuiles?)',
    self: /(?<![\p{L}])(?:je|j(?=['’])|mon|ma|mes|moi)(?![\p{L}])/iu, follow: /^\s*(?:et|aussi)(?![\p{L}])|(?<![\p{L}])(?:son|sa|ses|leurs?|il|elle|là-bas)(?![\p{L}])/iu,
    sure: (N, X) => [`(?<![\\p{L}])${X}(?:\\s+\\p{L}+){0,2}?\\s+(?:de\\s+|d['’]|à\\s+)${N}(?![\\p{L}])`, `(?<![\\p{L}])(?:qu['’]?\\s*a|que fait|qu['’]est-ce qu(?:e|['’])\\s*a?)\\s*(?:\\p{L}+\\s+){0,2}?${N}(?![\\p{L}])`, `(?<![\\p{L}])${N}\\s+(?:a|a-t-(?:il|elle)|est(?:-(?:il|elle))?)(?![\\p{L}])[^.?!]{0,40}?(?:${X}|libre|occupée?|prévu)`],
    maybe: (N, X) => [`(?<![\\p{L}])${X}\\s+(?:chez|avec)\\s+${N}(?![\\p{L}])`] },
  es: { noun: '(?:citas?|agenda|calendario|tareas?|notas?|entradas?|datos|finanzas|gastos?|ingresos?|saldo|presupuesto|ahorros?|suscripci\\p{L}*|listas?|horas|horario|informe|solicitud|marcadores?|viajes?|paquetes?|hábitos?|comidas?|planes?|accesos?|contraseña|mensajes?|chat|fichas?)',
    self: /(?<![\p{L}])(?:yo|mi|mis|mí|tengo|he)(?![\p{L}])/iu, follow: /^\s*¿?\s*(?:y|también)(?![\p{L}])|(?<![\p{L}])(?:su|sus|él|ella|allí)(?![\p{L}])/iu,
    sure: (N, X) => [`(?<![\\p{L}])${X}(?:\\s+\\p{L}+){0,2}?\\s+de\\s+${N}(?![\\p{L}])`, `(?<![\\p{L}])qué\\s+(?:\\p{L}+\\s+){0,2}?(?:tiene|hace|planea)\\s+(?:\\p{L}+\\s+){0,2}?${N}(?![\\p{L}])`, `(?<![\\p{L}])(?:tiene|está)\\s+${N}(?![\\p{L}])[^.?!]{0,40}?(?:${X}|libre|ocupad|planead)`, `(?<![\\p{L}])${N}\\s+(?:tiene|está)(?![\\p{L}])[^.?!]{0,40}?(?:${X}|libre|ocupad)`],
    maybe: (N, X) => [`(?<![\\p{L}])${X}\\s+(?:con|en casa de)\\s+${N}(?![\\p{L}])`] },
  ja: { noun: '(?:予定|カレンダー|タスク|やること|メモ|登録|データ|家計|支出|収入|残高|予算|貯金|サブスク|リスト|勤務|残業|時間割|成績|記録|履歴書|ブックマーク|旅行|荷物|習慣|献立|ログイン|パスワード|メッセージ|チャット|タイル)',
    self: /私|僕|俺|わたし|自分の/u, follow: /^\s*(?:じゃあ|では|それと|あと|また)|彼|彼女|その人/u,
    sure: (N, X) => [`${N}\\s*(?:さん|くん|ちゃん|君)?の[^。？?！!]{0,8}?${X}`, `${N}\\s*(?:さん|くん|ちゃん|君)?(?:は|が)[^。？?！!]{0,16}?(?:暇|忙し|空いて|何をする|何がある|予定)`], maybe: () => [] },
  zh: { noun: '(?:日程|日历|约会|安排|任务|待办|笔记|条目|记录|数据|财务|支出|收入|余额|预算|存款|订阅|清单|工时|加班|课程表|成绩|简历|书签|旅行|包裹|习惯|菜单|登录|密码|消息|聊天|卡片)',
    self: /我/u, follow: /^\s*(?:那|还有|另外)|他|她|那边/u,
    sure: (N, X) => [`${N}\\s*的[^。？?！!]{0,8}?${X}`, `${N}\\s*(?:今天|明天|本周|这周|下周)?[^。？?！!]{0,6}?(?:有什么|有空|忙不忙|在做什么|要做什么)`], maybe: () => [] }
};

// Schlusssatz des Auftrags an das Modell, in der Zielsprache: kleine Modelle halten sich so eher daran
const REPLY = { en: 'Always reply in English.', fr: 'Réponds toujours en français.', es: 'Responde siempre en español.', ja: '必ず日本語で答えてください。', zh: '请务必用简体中文回答。' };

module.exports = { WORDS, TIME, OTHERS, REPLY };
