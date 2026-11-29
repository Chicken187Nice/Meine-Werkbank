// Bewerbungs-Kit: feste Texte der Unterlagen (Lebenslauf, Anschreiben) in allen Sprachen der Website.
// Was die Person selbst geschrieben hat, bleibt wie getippt. Vorgaben zum Anklicken (Skills, Sprachniveau,
// „gefunden auf …“) werden anhand ihrer Position in den Listen in die gewählte Sprache übertragen.
(() => {
  const P = {
    sprache: {
      de: ['Deutsch', 'Englisch', 'Französisch', 'Spanisch', 'Italienisch', 'Russisch', 'Türkisch', 'Polnisch', 'Japanisch', 'Chinesisch'],
      en: ['German', 'English', 'French', 'Spanish', 'Italian', 'Russian', 'Turkish', 'Polish', 'Japanese', 'Chinese'],
      fr: ['Allemand', 'Anglais', 'Français', 'Espagnol', 'Italien', 'Russe', 'Turc', 'Polonais', 'Japonais', 'Chinois'],
      es: ['Alemán', 'Inglés', 'Francés', 'Español', 'Italiano', 'Ruso', 'Turco', 'Polaco', 'Japonés', 'Chino'],
      ja: ['ドイツ語', '英語', 'フランス語', 'スペイン語', 'イタリア語', 'ロシア語', 'トルコ語', 'ポーランド語', '日本語', '中国語'],
      zh: ['德语', '英语', '法语', '西班牙语', '意大利语', '俄语', '土耳其语', '波兰语', '日语', '中文']
    },
    niveau: {
      de: ['Muttersprache', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1', 'fließend', 'gut', 'Grundkenntnisse'],
      en: ['Native', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1', 'Fluent', 'Good', 'Basic knowledge'],
      fr: ['Langue maternelle', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1', 'Courant', 'Bon niveau', 'Notions'],
      es: ['Lengua materna', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1', 'Fluido', 'Buen nivel', 'Conocimientos básicos'],
      ja: ['母語', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1', '流暢', '良好', '基礎レベル'],
      zh: ['母语', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1', '流利', '良好', '基础']
    },
    skills: {
      de: ['Netzwerke', 'MS Office', 'Teamfähigkeit', 'Zuverlässigkeit', 'Selbstständigkeit'],
      en: ['Networking', 'MS Office', 'Teamwork', 'Reliability', 'Working independently'],
      fr: ['Réseaux', 'MS Office', "Esprit d'équipe", 'Fiabilité', 'Autonomie'],
      es: ['Redes', 'MS Office', 'Trabajo en equipo', 'Fiabilidad', 'Autonomía'],
      ja: ['ネットワーク', 'MS Office', '協調性', '誠実さ', '自主性'],
      zh: ['网络技术', 'MS Office', '团队合作', '可靠', '独立工作能力']
    },
    fuehrerschein: {
      de: ['Klasse B', 'BF17'], en: ['Category B', 'BF17 (accompanied driving)'], fr: ['Permis B', 'BF17 (conduite accompagnée)'], es: ['Permiso B', 'BF17 (conducción acompañada)'], ja: ['普通免許（B）', 'BF17（同乗運転）'], zh: ['B类驾照', 'BF17（陪驾）']
    },
    hobby: {
      de: ['Programmieren', 'Homelab', 'Spieleentwicklung', 'Technik', 'Sport', 'Musik', 'Lesen', 'Reisen', 'Kochen', 'Fotografie'],
      en: ['Programming', 'Homelab', 'Game development', 'Technology', 'Sport', 'Music', 'Reading', 'Travel', 'Cooking', 'Photography'],
      fr: ['Programmation', 'Homelab', 'Développement de jeux', 'Technique', 'Sport', 'Musique', 'Lecture', 'Voyages', 'Cuisine', 'Photographie'],
      es: ['Programación', 'Homelab', 'Desarrollo de videojuegos', 'Tecnología', 'Deporte', 'Música', 'Lectura', 'Viajes', 'Cocina', 'Fotografía'],
      ja: ['プログラミング', 'ホームラボ', 'ゲーム開発', 'テクノロジー', 'スポーツ', '音楽', '読書', '旅行', '料理', '写真'],
      zh: ['编程', '家庭服务器', '游戏开发', '科技', '运动', '音乐', '阅读', '旅行', '烹饪', '摄影']
    },
    source: {
      de: ['auf Ihrer Website', 'auf StepStone', 'auf Indeed', 'bei der Agentur für Arbeit', 'auf der Ausbildungsmesse'],
      en: ['on your website', 'on StepStone', 'on Indeed', 'at the employment agency', 'at the training fair'],
      fr: ['sur votre site web', 'sur StepStone', 'sur Indeed', "à l'agence pour l'emploi", 'au salon de la formation'],
      es: ['en su página web', 'en StepStone', 'en Indeed', 'en la oficina de empleo', 'en la feria de formación'],
      ja: ['貴社ウェブサイト', 'StepStone', 'Indeed', '職業安定所', '就職フェア'],
      zh: ['贵公司网站', 'StepStone', 'Indeed', '就业服务中心', '职业教育展会']
    }
  };
  // Überschriften der Bereiche im Lebenslauf
  const S = {
    en: { profil: 'Profile', beruf: 'Work experience', ausbildung: 'Apprenticeship', praktikum: 'Internships', bildung: 'Education', studium: 'University studies', zertifikat: 'Training & certificates', projekt: 'Projects', ehrenamt: 'Volunteering', preis: 'Awards', referenz: 'References', skills: 'Skills', sprachen: 'Languages', fuehrerschein: "Driving licence", hobby: 'Interests', eigen: 'Further information' },
    fr: { profil: 'Profil', beruf: 'Expérience professionnelle', ausbildung: 'Formation en alternance', praktikum: 'Stages', bildung: 'Formation', studium: 'Études supérieures', zertifikat: 'Formation continue et certificats', projekt: 'Projets', ehrenamt: 'Bénévolat', preis: 'Distinctions', referenz: 'Références', skills: 'Compétences', sprachen: 'Langues', fuehrerschein: 'Permis de conduire', hobby: "Centres d'intérêt", eigen: 'Informations complémentaires' },
    es: { profil: 'Perfil', beruf: 'Experiencia laboral', ausbildung: 'Formación profesional', praktikum: 'Prácticas', bildung: 'Formación académica', studium: 'Estudios universitarios', zertifikat: 'Cursos y certificados', projekt: 'Proyectos', ehrenamt: 'Voluntariado', preis: 'Premios', referenz: 'Referencias', skills: 'Competencias', sprachen: 'Idiomas', fuehrerschein: 'Permiso de conducir', hobby: 'Intereses', eigen: 'Información adicional' },
    ja: { profil: '自己紹介', beruf: '職歴', ausbildung: '職業訓練', praktikum: 'インターンシップ', bildung: '学歴', studium: '大学', zertifikat: '研修・資格', projekt: 'プロジェクト', ehrenamt: 'ボランティア活動', preis: '受賞歴', referenz: '推薦者', skills: 'スキル', sprachen: '語学', fuehrerschein: '運転免許', hobby: '興味・関心', eigen: 'その他' },
    zh: { profil: '个人简介', beruf: '工作经历', ausbildung: '职业培训', praktikum: '实习经历', bildung: '教育背景', studium: '大学经历', zertifikat: '进修与证书', projekt: '项目经历', ehrenamt: '志愿服务', preis: '荣誉奖项', referenz: '推荐人', skills: '技能', sprachen: '语言能力', fuehrerschein: '驾驶证', hobby: '兴趣爱好', eigen: '其他信息' }
  };
  const my = sep => (m, j) => j ? (m ? String(m).padStart(2, '0') + sep + j : String(j)) : '';
  const long = loc => iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }); };
  const cjkMy = (m, j) => j ? `${j}年${m ? +m + '月' : ''}` : '';
  const D = {
    de: {
      html: 'de', my: my('/'), date: iso => iso.split('-').reverse().join('.'), since: a => 'seit ' + a, untilNow: 'bis heute', span: ' – ',
      born: (d, o) => `geb. ${d}${o ? ' in ' + o : ''}`, birthplace: 'Geburtsort', colon: ': ', nation: 'Staatsangehörigkeit', family: 'Familienstand', available: d => 'Verfügbar ab ' + d,
      labels: { schule: 'Berufsschule', abschluss: 'Abschluss', note: 'Note', result: 'Ergebnis', fach: 'Schwerpunkte', tech: 'Technologien' }, list: ', ',
      hello: (a, n) => a === 'frau' && n ? `Sehr geehrte Frau ${n},` : a === 'herr' && n ? `Sehr geehrter Herr ${n},` : 'Sehr geehrte Damen und Herren,',
      person: (a, n) => (a === 'frau' ? 'Frau ' : a === 'herr' ? 'Herrn ' : '') + n, subject: j => `Bewerbung als ${j}`, ref: 'Referenznummer', intro: s => `mit großem Interesse habe ich Ihre Ausschreibung ${s} gelesen.`,
      agree: 'nach Absprache', now: 'ab sofort', from: d => 'ab dem ' + d, salary: x => `Meine Gehaltsvorstellung liegt bei ${x}.`, notice: x => `Meine Kündigungsfrist beträgt ${x}.`,
      start: s => `Ich kann ${s} bei Ihnen starten und freue mich auf ein persönliches Gespräch.`, bye: 'Mit freundlichen Grüßen', ps: 'PS: ', attach: 'Anlagen: ', place: (c, d) => (c ? c + ', ' : '') + d, joiner: ' '
    },
    en: {
      html: 'en', my: my('/'), date: long('en-GB'), since: a => 'since ' + a, untilNow: 'to present', span: ' – ',
      born: (d, o) => `Born ${d}${o ? ' in ' + o : ''}`, birthplace: 'Place of birth', colon: ': ', nation: 'Nationality', family: 'Marital status', available: d => 'Available from ' + d,
      labels: { schule: 'Vocational school', abschluss: 'Degree', note: 'Grade', result: 'Result', fach: 'Focus areas', tech: 'Technologies' }, list: ', ',
      hello: (a, n) => a === 'frau' && n ? `Dear Ms ${n},` : a === 'herr' && n ? `Dear Mr ${n},` : 'Dear Sir or Madam,',
      person: (a, n) => (a === 'frau' ? 'Ms ' : a === 'herr' ? 'Mr ' : '') + n, subject: j => `Application for the position of ${j}`, ref: 'Reference number', intro: s => `I read your job advertisement ${s} with great interest.`,
      agree: 'by arrangement', now: 'immediately', from: d => 'from ' + d, salary: x => `My salary expectation is ${x}.`, notice: x => `My notice period is ${x}.`,
      start: (s, art) => `I can start ${art === 'agree' ? 'on a date to be agreed' : s} and look forward to meeting you in person.`, bye: 'Yours faithfully', byeNamed: 'Yours sincerely', ps: 'PS: ', attach: 'Enclosures: ', place: (c, d) => (c ? c + ', ' : '') + d, joiner: ' '
    },
    fr: {
      html: 'fr', my: my('/'), date: long('fr-FR'), since: a => 'depuis ' + a, untilNow: "jusqu'à aujourd'hui", span: ' – ',
      born: (d, o) => `Date de naissance : ${d}${o ? ', ' + o : ''}`, birthplace: 'Lieu de naissance', colon: ' : ', nation: 'Nationalité', family: 'Situation familiale', available: d => 'Disponible à partir du ' + d,
      labels: { schule: 'Centre de formation', abschluss: 'Diplôme', note: 'Note', result: 'Résultat', fach: 'Spécialités', tech: 'Technologies' }, list: ', ',
      hello: (a, n) => a === 'frau' && n ? `Madame ${n},` : a === 'herr' && n ? `Monsieur ${n},` : 'Madame, Monsieur,',
      person: (a, n) => (a === 'frau' ? 'Madame ' : a === 'herr' ? 'Monsieur ' : '') + n, subject: j => `Objet : candidature au poste de ${j}`, ref: 'Référence', intro: s => `C'est avec un grand intérêt que j'ai lu votre offre ${s}.`,
      agree: 'à convenir', now: 'immédiatement', from: d => 'à partir du ' + d, salary: x => `Mes prétentions salariales sont de ${x}.`, notice: x => `Mon préavis est de ${x}.`,
      start: (s, art) => `Je suis disponible ${art === 'agree' ? 'à une date à convenir' : s} et je serais ravi(e) de vous rencontrer.`, bye: "Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.", ps: 'P.-S. : ', attach: 'Pièces jointes : ', place: (c, d) => (c ? c + ', le ' : 'Le ') + d, joiner: ' '
    },
    es: {
      html: 'es', my: my('/'), date: long('es-ES'), since: a => 'desde ' + a, untilNow: 'hasta hoy', span: ' – ',
      born: (d, o) => `Fecha de nacimiento: ${d}${o ? ', ' + o : ''}`, birthplace: 'Lugar de nacimiento', colon: ': ', nation: 'Nacionalidad', family: 'Estado civil', available: d => 'Disponible a partir del ' + d,
      labels: { schule: 'Centro de formación', abschluss: 'Título', note: 'Nota', result: 'Resultado', fach: 'Especialidades', tech: 'Tecnologías' }, list: ', ',
      hello: (a, n) => a === 'frau' && n ? `Estimada Sra. ${n}:` : a === 'herr' && n ? `Estimado Sr. ${n}:` : 'Estimados señores:',
      person: (a, n) => (a === 'frau' ? 'Sra. ' : a === 'herr' ? 'Sr. ' : '') + n, subject: j => `Solicitud para el puesto de ${j}`, ref: 'Número de referencia', intro: s => `He leído con gran interés su oferta de empleo ${s}.`,
      agree: 'a convenir', now: 'de inmediato', from: d => 'a partir del ' + d, salary: x => `Mis expectativas salariales son de ${x}.`, notice: x => `Mi plazo de preaviso es de ${x}.`,
      start: (s, art) => `Puedo incorporarme ${art === 'agree' ? 'en la fecha que acordemos' : s} y me encantaría conocerles en una entrevista personal.`, bye: 'Atentamente,', ps: 'P. D.: ', attach: 'Documentos adjuntos: ', place: (c, d) => (c ? c + ', ' : '') + d, joiner: ' '
    },
    ja: {
      html: 'ja', my: cjkMy, date: long('ja-JP'), since: a => a + '～現在', untilNow: '現在まで', span: '～',
      born: (d, o) => `生年月日：${d}${o ? '　出生地：' + o : ''}`, birthplace: '出生地', colon: '：', nation: '国籍', family: '婚姻状況', available: d => d + 'から勤務可能',
      labels: { schule: '職業学校', abschluss: '学位', note: '成績', result: '結果', fach: '重点分野', tech: '使用技術' }, list: '、',
      hello: (a, n) => (a !== 'allg' && n ? `${n}様` : '採用ご担当者様'), person: (a, n) => n + '様', subject: j => `${j}職への応募`, ref: '整理番号', intro: s => `拝啓　${s}にて貴社の求人情報を拝見し、大変興味を持ちました。`,
      agree: 'ご相談のうえ', now: 'すぐに', from: d => d + 'から', salary: x => `希望給与は${x}です。`, notice: x => `現職の退職予告期間は${x}です。`,
      start: s => `${s}勤務を開始できます。面接の機会をいただけましたら幸いです。`, bye: '敬具', ps: '追伸：', attach: '添付書類：', place: (c, d) => d, joiner: ''
    },
    zh: {
      html: 'zh-CN', my: cjkMy, date: long('zh-CN'), since: a => a + '至今', untilNow: '至今', span: ' – ',
      born: (d, o) => `出生日期：${d}${o ? '　出生地：' + o : ''}`, birthplace: '出生地', colon: '：', nation: '国籍', family: '婚姻状况', available: d => '可到岗日期：' + d,
      labels: { schule: '职业学校', abschluss: '学位', note: '成绩', result: '结果', fach: '重点方向', tech: '技术' }, list: '，',
      hello: (a, n) => a === 'frau' && n ? `尊敬的${n}女士：` : a === 'herr' && n ? `尊敬的${n}先生：` : '尊敬的招聘负责人：',
      person: (a, n) => n + (a === 'frau' ? '女士' : a === 'herr' ? '先生' : ''), subject: j => `应聘${j}职位`, ref: '参考编号', intro: s => `我在${s}看到贵公司的招聘信息，非常感兴趣。`,
      agree: '时间面议', now: '即刻', from: d => '自' + d + '起', salary: x => `我的期望薪资为${x}。`, notice: x => `我目前的离职通知期为${x}。`,
      start: (s, art) => `${art === 'agree' ? '到岗时间可以面议' : '我可以' + s + '到岗'}，期待与您面谈。`, bye: '此致\n敬礼', ps: '附言：', attach: '附件：', place: (c, d) => (c ? c + '，' : '') + d, joiner: ''
    }
  };
  const lang = (window.WBI18N && D[window.WBI18N.lang]) ? window.WBI18N.lang : 'de';
  // Eine angeklickte Vorgabe (aus irgendeiner Sprache) in die gewählte Sprache übertragen; Eigenes bleibt
  function local(kind, value) {
    const list = P[kind]; if (!list || list[lang].includes(value)) return value;
    for (const words of Object.values(list)) { const i = words.indexOf(value); if (i >= 0) return list[lang][i]; }
    return value;
  }
  window.WB_BW = { lang, t: D[lang], sections: S[lang] || null, presets: Object.fromEntries(Object.entries(P).map(([k, v]) => [k, v[lang]])), local };
})();
