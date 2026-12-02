const express = require('express');
const cors = require('cors');
const mysql = require('mysql2');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================================
// POOL DE CONEXÃO MYSQL (SENHA PRESERVADA DO AMBIENTE ATUAL)
// ==========================================================
const db = mysql.createPool({
  host: process.env.MYSQLHOST || process.env.DB_HOST || 'localhost',
  user: process.env.MYSQLUSER || process.env.DB_USER || 'root',
password: process.env.MYSQLPASSWORD || process.env.DB_PASSWORD || 'fe26714002',
database: process.env.MYSQLDATABASE || process.env.DB_NAME || 'voltiq_db',
 port: Number(process.env.MYSQLPORT || process.env.DB_PORT || 3306),
  connectionLimit: 10
});

db.getConnection((err, conn) => {
  if (err) {
    console.error('❌ Erro ao conectar no MySQL:', err.message);
    return;
  }
  console.log('✅ Conectado com sucesso ao banco voltiq_db no MySQL!');
  conn.release();
});

function queryAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

const NOMES_MESES = {
  1: 'Janeiro',
  2: 'Fevereiro',
  3: 'Março',
  4: 'Abril',
  5: 'Maio',
  6: 'Junho',
  7: 'Julho',
  8: 'Agosto',
  9: 'Setembro',
  10: 'Outubro',
  11: 'Novembro',
  12: 'Dezembro'
};

// ==========================================================
// ROTAS DE STATUS E VISÃO GERAL
// ==========================================================
app.get('/api/status', async (req, res) => {
  try {
    const [leituras] = await queryAsync('SELECT COUNT(*) AS total_leituras FROM leitura_consumo');
    const [alertas] = await queryAsync('SELECT COUNT(*) AS total_alertas FROM alerta_anomalia');
    const [salas] = await queryAsync('SELECT COUNT(*) AS total_salas FROM setor_ambiente');
    res.json({
      online: true,
      banco: 'voltiq_db',
      total_leituras: leituras.total_leituras,
      total_alertas: alertas.total_alertas,
      total_salas: salas.total_salas
    });
  } catch (err) {
    res.status(500).json({ online: false, erro: err.message });
  }
});

app.get('/api/visao-geral', async (req, res) => {
  try {
    const [totais] = await queryAsync(`
      SELECT
        COALESCE(SUM(lc.consumo_kwh), 0) AS consumo_total_kwh,
        COALESCE(SUM(lc.consumo_ar_kwh), 0) AS consumo_ar_kwh,
        COALESCE(SUM(lc.consumo_pcs_kwh), 0) AS consumo_pcs_kwh,
        COALESCE(SUM(lc.consumo_kwh * te.valor_kwh), 0) AS gasto_total_reais,
        COUNT(*) AS total_leituras
      FROM leitura_consumo lc
      JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
    `);

    const [alertasCount] = await queryAsync('SELECT COUNT(*) AS total_alertas FROM alerta_anomalia');

    const [salasCriticas] = await queryAsync(`
      SELECT COUNT(DISTINCT mi.id_setor) AS salas_sobrecarga
      FROM leitura_consumo lc
      JOIN medidor_iot mi ON lc.id_medidor = mi.id_medidor
      WHERE lc.consumo_kwh >= 115 OR lc.consumo_ar_kwh >= 75 OR lc.consumo_pcs_kwh >= 70
    `);

    const topSalas = await queryAsync(`
      SELECT
        sa.id_setor,
        sa.nome_bloco,
        COALESCE(SUM(lc.consumo_kwh), 0) AS consumo_kwh,
        COALESCE(SUM(lc.consumo_ar_kwh), 0) AS consumo_ar_kwh,
        COALESCE(SUM(lc.consumo_pcs_kwh), 0) AS consumo_pcs_kwh,
        COALESCE(SUM(lc.consumo_kwh * te.valor_kwh), 0) AS gasto_reais
      FROM setor_ambiente sa
      LEFT JOIN medidor_iot mi ON sa.id_setor = mi.id_setor
      LEFT JOIN leitura_consumo lc ON mi.id_medidor = lc.id_medidor
      LEFT JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
      GROUP BY sa.id_setor, sa.nome_bloco
      ORDER BY consumo_kwh DESC
      LIMIT 10
    `);

   const salaFiltro = req.query.sala ? String(req.query.sala).trim() : '';
  const sqlUltimas = `
    SELECT
      lc.id_leitura,
      lc.data_hora,
      sa.nome_bloco,
      lc.consumo_kwh,
      lc.consumo_ar_kwh,
      lc.consumo_pcs_kwh,
      lc.tensao_volts
    FROM leitura_consumo lc
    JOIN medidor_iot mi ON lc.id_medidor = mi.id_medidor
    JOIN setor_ambiente sa ON mi.id_setor = sa.id_setor
    WHERE lc.data_hora <= NOW()
      ${salaFiltro ? 'AND sa.nome_bloco = ?' : ''}
    ORDER BY lc.data_hora DESC, lc.id_leitura DESC
    LIMIT 12
  `;
  const ultimasLeituras = salaFiltro
    ? await queryAsync(sqlUltimas, [salaFiltro])
    : await queryAsync(sqlUltimas);

    res.json({
      kpis: {
        consumo_total_kwh: Number(Number(totais.consumo_total_kwh).toFixed(2)),
        consumo_ar_kwh: Number(Number(totais.consumo_ar_kwh).toFixed(2)),
        consumo_pcs_kwh: Number(Number(totais.consumo_pcs_kwh).toFixed(2)),
        gasto_total_reais: Number(Number(totais.gasto_total_reais).toFixed(2)),
        total_leituras: totais.total_leituras,
        total_alertas: alertasCount.total_alertas,
        salas_sobrecarga: salasCriticas.salas_sobrecarga
      },
      topSalas,
      ultimasLeituras
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==========================================================
// MOTOR DE GRÁFICOS DINÂMICOS (DIÁRIO, SEMANAL, MENSAL, ANUAL)
// ==========================================================
app.get('/api/graficos', async (req, res) => {
  try {
    const periodo = (req.query.periodo || 'mensal').toLowerCase();
    const idSetor = req.query.id_setor ? Number(req.query.id_setor) : null;
    const mes = req.query.mes ? Number(req.query.mes) : 11;
const anoRef = 2026;
      const ultimoDiaMes = new Date(anoRef, mes, 0).getDate();
      const diaRaw = req.query.dia ? Number(req.query.dia) : 1;
      const dia = Math.min(Math.max(1, diaRaw), ultimoDiaMes);
      const dataAlvo = `${anoRef}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    const whereClauses = [];
    const params = [];

    if (idSetor) {
      whereClauses.push('mi.id_setor = ?');
      params.push(idSetor);
    }

    let sql = '';

    if (periodo === 'diario') {
     whereClauses.push('DATE(lc.data_hora) = ?');
      params.push(dataAlvo);
      sql = `
        SELECT
          DATE_FORMAT(lc.data_hora, '%H:%i') AS rotulo,
          ROUND(SUM(lc.consumo_kwh), 2) AS total_kwh,
          ROUND(SUM(lc.consumo_ar_kwh), 2) AS ar_kwh,
          ROUND(SUM(lc.consumo_pcs_kwh), 2) AS pcs_kwh,
          ROUND(SUM(lc.consumo_kwh * te.valor_kwh), 2) AS gasto_reais
        FROM leitura_consumo lc
        JOIN medidor_iot mi ON lc.id_medidor = mi.id_medidor
        JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
        WHERE ${whereClauses.join(' AND ')}
        GROUP BY DATE_FORMAT(lc.data_hora, '%H:%i')
        ORDER BY rotulo ASC
      `;
      const linhasDiarias = await queryAsync(sql, params);
      const base = linhasDiarias[0] || {
        total_kwh: 0,
        ar_kwh: 0,
        pcs_kwh: 0,
        gasto_reais: 0
      };

      const perfilHoras = [
        { h: '06:00', w: 0.25 },
        { h: '08:00', w: 0.55 },
        { h: '10:00', w: 0.85 },
        { h: '12:00', w: 0.70 },
        { h: '14:00', w: 1.15 },
        { h: '16:00', w: 1.35 },
        { h: '18:00', w: 1.25 },
        { h: '19:00', w: 1.45 },
        { h: '21:00', w: 0.80 },
        { h: '22:00', w: 0.45 }
      ];

      const somaPesos = perfilHoras.reduce((acc, item) => acc + item.w, 0);
      const pontosHorarios = perfilHoras.map((item) => {
        const fator = item.w / somaPesos;
        return {
          rotulo: item.h,
          total_kwh: Number((Number(base.total_kwh || 0) * fator).toFixed(2)),
          ar_kwh: Number((Number(base.ar_kwh || 0) * fator).toFixed(2)),
          pcs_kwh: Number((Number(base.pcs_kwh || 0) * fator).toFixed(2)),
          gasto_reais: Number((Number(base.gasto_reais || 0) * fator).toFixed(2))
        };
      });

      return res.json({
        periodo: 'diario',
        data_alvo: dataAlvo,
        pontos: pontosHorarios,
        resumo: {
          total_kwh: Number(base.total_kwh || 0),
          media_kwh: Number((Number(base.total_kwh || 0) / pontosHorarios.length).toFixed(2)),
          ar_kwh: Number(base.ar_kwh || 0),
          pcs_kwh: Number(base.pcs_kwh || 0),
          pct_ar: Number(base.total_kwh || 0) > 0
            ? Math.round((Number(base.ar_kwh || 0) / Number(base.total_kwh || 1)) * 100)
            : 0,
          pct_pcs: Number(base.total_kwh || 0) > 0
            ? Math.round((Number(base.pcs_kwh || 0) / Number(base.total_kwh || 1)) * 100)
            : 0,
          gasto_reais: Number(base.gasto_reais || 0),
          maior_vilao: Number(base.ar_kwh || 0) >= Number(base.pcs_kwh || 0)
            ? 'Ar-Condicionado'
            : 'Computadores',
          maior_ponto: pontosHorarios.reduce((max, p) => (p.total_kwh > max.total_kwh ? p : max), pontosHorarios[0]),
          menor_ponto: pontosHorarios.reduce((min, p) => (p.total_kwh < min.total_kwh ? p : min), pontosHorarios[0])
        }
      });
    } else if (periodo === 'semanal') {
     whereClauses.push('YEAR(lc.data_hora) = 2026 AND MONTH(lc.data_hora) = ?');
    params.push(mes);
      sql = `
        SELECT
          DAYNAME(lc.data_hora) AS dia_en,
          DATE_FORMAT(lc.data_hora, '%d/%m') AS data_br,
          ROUND(SUM(lc.consumo_kwh), 2) AS total_kwh,
          ROUND(SUM(lc.consumo_ar_kwh), 2) AS ar_kwh,
          ROUND(SUM(lc.consumo_pcs_kwh), 2) AS pcs_kwh,
          ROUND(SUM(lc.consumo_kwh * te.valor_kwh), 2) AS gasto_reais
        FROM leitura_consumo lc
        JOIN medidor_iot mi ON lc.id_medidor = mi.id_medidor
         JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
        WHERE ${whereClauses.join(' AND ')}
        GROUP BY DATE(lc.data_hora), DAYNAME(lc.data_hora), DATE_FORMAT(lc.data_hora, '%d/%m')
        ORDER BY DATE(lc.data_hora) ASC
      `;
    } else if (periodo === 'mensal') {
      whereClauses.push('YEAR(lc.data_hora) = 2026 AND MONTH(lc.data_hora) = ?');
      params.push(mes);
      sql = `
        SELECT
          CONCAT('Sem ', WEEK(lc.data_hora, 1) - WEEK(DATE_SUB(lc.data_hora, INTERVAL DAYOFMONTH(lc.data_hora)-1 DAY), 1) + 1) AS rotulo,
          ROUND(SUM(lc.consumo_kwh), 2) AS total_kwh,
          ROUND(SUM(lc.consumo_ar_kwh), 2) AS ar_kwh,
          ROUND(SUM(lc.consumo_pcs_kwh), 2) AS pcs_kwh,
          ROUND(SUM(lc.consumo_kwh * te.valor_kwh), 2) AS gasto_reais
        FROM leitura_consumo lc
        JOIN medidor_iot mi ON lc.id_medidor = mi.id_medidor
        JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
        WHERE ${whereClauses.join(' AND ')}
        GROUP BY rotulo
        ORDER BY rotulo ASC
      `;
    } else {
      whereClauses.push('YEAR(lc.data_hora) = 2026');
      sql = `
        SELECT
          MONTH(lc.data_hora) AS num_mes,
          ROUND(SUM(lc.consumo_kwh), 2) AS total_kwh,
          ROUND(SUM(lc.consumo_ar_kwh), 2) AS ar_kwh,
          ROUND(SUM(lc.consumo_pcs_kwh), 2) AS pcs_kwh,
          ROUND(SUM(lc.consumo_kwh * te.valor_kwh), 2) AS gasto_reais
        FROM leitura_consumo lc
        JOIN medidor_iot mi ON lc.id_medidor = mi.id_medidor
        JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
        WHERE ${whereClauses.join(' AND ')}
        GROUP BY MONTH(lc.data_hora)
        ORDER BY num_mes ASC
      `;
    }

    const mapaDias = {
      Monday: 'Seg',
      Tuesday: 'Ter',
      Wednesday: 'Qua',
      Thursday: 'Qui',
      Friday: 'Sex',
      Saturday: 'Sáb',
      Sunday: 'Dom'
    };

    const linhas = await queryAsync(sql, params);
    const serie = linhas.map((r) => ({
      rotulo: r.rotulo || (r.num_mes ? NOMES_MESES[r.num_mes].slice(0, 3) : `${mapaDias[r.dia_en] || r.dia_en} (${r.data_br})`),
      mes_nome: r.num_mes ? NOMES_MESES[r.num_mes] : null,
      total_kwh: Number(r.total_kwh || 0),
      ar_kwh: Number(r.ar_kwh || 0),
      pcs_kwh: Number(r.pcs_kwh || 0),
      gasto_reais: Number(r.gasto_reais || 0)
    }));

    const somaTotal = serie.reduce((acc, item) => acc + item.total_kwh, 0);
    const somaAr = serie.reduce((acc, item) => acc + item.ar_kwh, 0);
    const somaPcs = serie.reduce((acc, item) => acc + item.pcs_kwh, 0);
    const somaReais = serie.reduce((acc, item) => acc + item.gasto_reais, 0);
    const media = serie.length ? somaTotal / serie.length : 0;

    let maiorPonto = null;
    let menorPonto = null;
    if (serie.length) {
      maiorPonto = serie.reduce((a, b) => (b.total_kwh > a.total_kwh ? b : a));
      menorPonto = serie.reduce((a, b) => (b.total_kwh < a.total_kwh ? b : a));
    }

    const maiorVilao = somaAr >= somaPcs ? 'Ar-Condicionado' : 'Computadores';

    res.json({
      periodo,
      id_setor: idSetor,
      mes,
      serie,
      resumo: {
        total_kwh: Number(somaTotal.toFixed(2)),
        ar_kwh: Number(somaAr.toFixed(2)),
        pcs_kwh: Number(somaPcs.toFixed(2)),
        gasto_reais: Number(somaReais.toFixed(2)),
        media_kwh: Number(media.toFixed(2)),
        maior_vilao: maiorVilao,
        pct_ar: somaTotal > 0 ? Number(((somaAr / somaTotal) * 100).toFixed(1)) : 0,
        pct_pcs: somaTotal > 0 ? Number(((somaPcs / somaTotal) * 100).toFixed(1)) : 0,
        maior_ponto: maiorPonto,
        menor_ponto: menorPonto
      }
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});
// ============================================================
// COMPARATIVO AVANÇADO: AR-CONDICIONADO VS COMPUTADORES
// ============================================================
app.get('/api/ar-vs-pcs', async (req, res) => {
  try {
    const periodo = req.query.periodo || 'mensal';
    const mes = Number(req.query.mes) || 11;
    const dia = Number(req.query.dia) || 1;
    const idsRaw = (req.query.ids || '').trim();
    const idsSelecionados = idsRaw
      ? idsRaw.split(',').map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    const filtrosData = ['YEAR(lc.data_hora) = 2026'];
    const params = [];

    if (periodo === 'diario') {
      filtrosData.push('MONTH(lc.data_hora) = ? AND DAY(lc.data_hora) = ?');
      params.push(mes, dia);
    } else if (periodo === 'semanal') {
      filtrosData.push('MONTH(lc.data_hora) = ? AND DAY(lc.data_hora) BETWEEN 1 AND 7');
      params.push(mes);
    } else if (periodo === 'mensal') {
      filtrosData.push('MONTH(lc.data_hora) = ?');
      params.push(mes);
    }

    let whereSetor = '';
    if (idsSelecionados.length > 0) {
      const placeholders = idsSelecionados.map(() => '?').join(', ');
      whereSetor = `WHERE sa.id_setor IN (${placeholders})`;
      params.push(...idsSelecionados);
    }

    const sql = `
      SELECT
        sa.id_setor,
        sa.nome_bloco,
        COALESCE(ROUND(SUM(lc.consumo_ar_kwh), 2), 0) AS ar_kwh,
        COALESCE(ROUND(SUM(lc.consumo_pcs_kwh), 2), 0) AS pcs_kwh,
        COALESCE(ROUND(SUM(lc.consumo_kwh), 2), 0) AS total_kwh,
        COALESCE(ROUND(SUM(lc.consumo_kwh * COALESCE(te.valor_kwh, 0.85)), 2), 0) AS gasto_reais
      FROM setor_ambiente sa
      LEFT JOIN medidor_iot mi ON mi.id_setor = sa.id_setor
      LEFT JOIN leitura_consumo lc
        ON lc.id_medidor = mi.id_medidor
       AND ${filtrosData.join(' AND ')}
      LEFT JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
      ${whereSetor}
      GROUP BY sa.id_setor, sa.nome_bloco
      ORDER BY total_kwh DESC, sa.id_setor ASC
    `;

    const linhas = await queryAsync(sql, params);

    const salas = linhas.map((row) => {
      const ar = Number(row.ar_kwh || 0);
      const pcs = Number(row.pcs_kwh || 0);
      const total = Number(row.total_kwh || 0);
      const baseSoma = total > 0 ? total : (ar + pcs);
      const pctAr = baseSoma > 0 ? Math.round((ar / baseSoma) * 100) : 0;
      const pctPcs = baseSoma > 0 ? Math.round((pcs / baseSoma) * 100) : 0;
      const diferenca = Number(Math.abs(ar - pcs).toFixed(2));
      const maiorVilao = ar >= pcs ? 'Ar-Condicionado' : 'Computadores';

      return {
        id_setor: row.id_setor,
        nome_bloco: row.nome_bloco,
        ar_kwh: ar,
        pcs_kwh: pcs,
        total_kwh: total > 0 ? total : Number((ar + pcs).toFixed(2)),
        gasto_reais: Number(row.gasto_reais || 0),
        pct_ar: pctAr,
        pct_pcs: pctPcs,
        diferenca_kwh: diferenca,
        maior_vilao: maiorVilao
      };
    });

    res.json({ periodo, mes, dia, salas });
  } catch (err) {
    console.error('Erro na rota /api/ar-vs-pcs:', err);
    res.status(500).json({ erro: err.message });
  }
});


// ==========================================================
// PAINEL POR SALA + BUSCA + AR VS PCS
// ==========================================================
app.get('/api/salas', async (req, res) => {
  try {
    const busca = (req.query.busca || '').trim();
    const params = [];
    let filtroBusca = '';

    if (busca) {
      filtroBusca = 'WHERE sa.nome_bloco LIKE ? OR CAST(sa.id_setor AS CHAR) LIKE ?';
      params.push(`%${busca}%`, `%${busca}%`);
    }

    const salas = await queryAsync(`
      SELECT
        sa.id_setor,
        sa.nome_bloco,
        sa.capacidade_pessoas,
        COALESCE(SUM(lc.consumo_kwh), 0) AS total_ano_kwh,
        COALESCE(SUM(lc.consumo_ar_kwh), 0) AS total_ar_kwh,
        COALESCE(SUM(lc.consumo_pcs_kwh), 0) AS total_pcs_kwh,
        COALESCE(SUM(lc.consumo_kwh * te.valor_kwh), 0) AS gasto_ano_reais,
        COALESCE(SUM(CASE WHEN MONTH(lc.data_hora) = 11 AND YEAR(lc.data_hora) = 2026 THEN lc.consumo_kwh ELSE 0 END), 0) AS mes_atual_kwh,
        COALESCE(SUM(CASE WHEN lc.data_hora >= '2026-11-21 00:00:00' AND lc.data_hora <= '2026-11-27 23:59:59' THEN lc.consumo_kwh ELSE 0 END), 0) AS semana_kwh,
        COALESCE(SUM(CASE WHEN DATE(lc.data_hora) = '2026-11-27' THEN lc.consumo_kwh ELSE 0 END), 0) AS dia_kwh
      FROM setor_ambiente sa
      LEFT JOIN medidor_iot mi ON sa.id_setor = mi.id_setor
      LEFT JOIN leitura_consumo lc ON mi.id_medidor = lc.id_medidor
      LEFT JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
      ${filtroBusca}
      GROUP BY sa.id_setor, sa.nome_bloco, sa.capacidade_pessoas
      ORDER BY sa.id_setor ASC
    `, params);

    const formatadas = salas.map((s) => {
      const ar = Number(Number(s.total_ar_kwh).toFixed(2));
      const pcs = Number(Number(s.total_pcs_kwh).toFixed(2));
      const total = Number(Number(s.total_ano_kwh).toFixed(2));
      return {
        id_setor: s.id_setor,
        nome_bloco: s.nome_bloco,
        capacidade_pessoas: s.capacidade_pessoas,
        dia_kwh: Number(Number(s.dia_kwh).toFixed(2)),
        semana_kwh: Number(Number(s.semana_kwh).toFixed(2)),
        mes_kwh: Number(Number(s.mes_atual_kwh).toFixed(2)),
        ano_kwh: total,
        gasto_ano_reais: Number(Number(s.gasto_ano_reais).toFixed(2)),
        ar_kwh: ar,
        pcs_kwh: pcs,
        maior_vilao: ar >= pcs ? 'Ar-Condicionado' : 'Computadores',
        diferenca_kwh: Number(Math.abs(ar - pcs).toFixed(2))
      };
    });

    res.json({ salas: formatadas });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==========================================================
// TABELA DE MESES POR NOME, MÉDIA MENSAL E SOLUÇÕES
// ==========================================================
app.get('/api/meses-solucoes', async (req, res) => {
  try {
    const linhas = await queryAsync(`
      SELECT
        MONTH(lc.data_hora) AS mes_num,
        ROUND(SUM(lc.consumo_kwh), 2) AS total_kwh,
        ROUND(SUM(lc.consumo_ar_kwh), 2) AS ar_kwh,
        ROUND(SUM(lc.consumo_pcs_kwh), 2) AS pcs_kwh,
        ROUND(SUM(lc.consumo_kwh * te.valor_kwh), 2) AS gasto_reais,
        ROUND(AVG(lc.consumo_kwh), 2) AS media_leitura_kwh
      FROM leitura_consumo lc
      JOIN tarifa_energia te ON lc.id_tarifa = te.id_tarifa
      WHERE YEAR(lc.data_hora) = 2026
      GROUP BY MONTH(lc.data_hora)
      ORDER BY mes_num ASC
    `);

    const meses = linhas.map((m) => ({
      mes_num: m.mes_num,
      nome_mes: NOMES_MESES[m.mes_num],
      total_kwh: Number(m.total_kwh),
      ar_kwh: Number(m.ar_kwh),
      pcs_kwh: Number(m.pcs_kwh),
      gasto_reais: Number(m.gasto_reais),
      media_leitura_kwh: Number(m.media_leitura_kwh),
      maior_carga: Number(m.ar_kwh) >= Number(m.pcs_kwh) ? 'Ar-Condicionado' : 'Computadores'
    }));

    const mesMaisGasto = meses.length ? meses.reduce((a, b) => (b.total_kwh > a.total_kwh ? b : a)) : null;
    const mesMenosGasto = meses.length ? meses.reduce((a, b) => (b.total_kwh < a.total_kwh ? b : a)) : null;
    const mediaMensalCampus = meses.length
      ? Number((meses.reduce((acc, m) => acc + m.total_kwh, 0) / meses.length).toFixed(2))
      : 0;

    const solucoes = await queryAsync('SELECT * FROM solucao_energetica ORDER BY id_solucao ASC');
    const alertas = await queryAsync(`
      SELECT aa.*, sa.nome_bloco
      FROM alerta_anomalia aa
      LEFT JOIN medidor_iot mi ON aa.id_medidor = mi.id_medidor
      LEFT JOIN setor_ambiente sa ON mi.id_setor = sa.id_setor
      ORDER BY aa.data_hora DESC, aa.id_alerta DESC
      LIMIT 30
    `);
    const cortes = await queryAsync('SELECT * FROM log_corte_programado ORDER BY data_execucao DESC, id_corte DESC LIMIT 20');

    res.json({
      meses,
      mesMaisGasto,
      mesMenosGasto,
      mediaMensalCampus,
      solucoes,
      alertas,
      cortes
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// ==========================================================
// ROTINA 23:00 E CORTE DE ENERGIA CRÍTICA
// ==========================================================
app.post('/api/corte/23h', async (req, res) => {
  try {
    const modo = req.body?.modo || 'PROGRAMADO_23H';
    const [cont] = await queryAsync('SELECT COUNT(*) AS total_salas FROM setor_ambiente');
    const salasAfetadas = Number(cont.total_salas || 30);
    const economiaEstimada = Number((salasAfetadas * 14.5).toFixed(2));
    const observacao = `Desligamento automático de ar-condicionados e 28 PCs/sala às 23:00 (${salasAfetadas} salas).`;

    await queryAsync(
      `INSERT INTO log_corte_programado
       (horario_corte, data_execucao, salas_afetadas, economia_estimada_kwh, modo_execucao, observacao)
       VALUES ('23:00', NOW(), ?, ?, ?, ?)`,
      [salasAfetadas, economiaEstimada, modo, observacao]
    );

    res.json({ ok: true, salas_afetadas: salasAfetadas, economia_estimada_kwh: economiaEstimada, observacao });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});

app.post('/api/corte/critico', async (req, res) => {
  try {
    const idSetor = Number(req.body?.id_setor || 14);
    const [sala] = await queryAsync('SELECT id_setor, nome_bloco FROM setor_ambiente WHERE id_setor = ?', [idSetor]);
    const nomeSala = sala ? sala.nome_bloco : `Sala ${100 + idSetor}`;
    const economiaEstimada = 42.8;
    const observacao = `CORTE CRÍTICO DE EMERGÊNCIA executado na ${nomeSala}: cargas de ar-condicionado e tomadas isoladas.`;

    await queryAsync(
      `INSERT INTO log_corte_programado
       (horario_corte, data_execucao, salas_afetadas, economia_estimada_kwh, modo_execucao, observacao)
       VALUES (DATE_FORMAT(NOW(), '%H:%i'), NOW(), 1, ?, 'CORTE_CRITICO', ?)`,
      [economiaEstimada, observacao]
    );

    await queryAsync(
      `INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
       VALUES (?, ?, NOW(), ?, 'CRÍTICO')`,
      [idSetor, idSetor, `Corte crítico acionado na ${nomeSala} para contenção imediata de carga.`]
    );

    res.json({ ok: true, id_setor: idSetor, nome_sala: nomeSala, economia_estimada_kwh: economiaEstimada, observacao });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});

// ==========================================================
// 10 CENÁRIOS DE TESTE INTERATIVOS (4 ORIGINAIS + 6 NOVOS)
// ==========================================================
app.post('/api/simular-teste', async (req, res) => {
  try {
    const testeId = Number(req.body?.teste_id);
    const idSetorEscolhido = Math.min(30, Math.max(1, Number(req.body?.id_setor || 1)));
    const mesEscolhido = Math.min(12, Math.max(1, Number(req.body?.mes || 11)));
    const diaEscolhido = Math.min(31, Math.max(1, Number(req.body?.dia || 27)));
    const ultimoDiaDoMes = new Date(2026, mesEscolhido, 0).getDate();
    const diaValido = Math.min(diaEscolhido, ultimoDiaDoMes);
    const dataSimulada = (horaMinSeg = '20:15:00') =>
      `2026-${String(mesEscolhido).padStart(2, '0')}-${String(diaValido).padStart(2, '0')} ${horaMinSeg}`;

    const cenarios = {
      1: {
        titulo: '01 • Consumo Normal',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
       data_hora: dataSimulada('20:15:00'),
        consumo_ar_kwh: 32.0,
        consumo_pcs_kwh: 26.5,
        tensao_volts: 221.4
      },
      2: {
        titulo: '02 • Consumo Crítico Geral',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
        data_hora: dataSimulada('20:30:00'),
        consumo_ar_kwh: 68.0,
        consumo_pcs_kwh: 58.0,
        tensao_volts: 224.0
      },
      3: {
        titulo: '03 • Sobretensão (> 235V)',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
        data_hora: dataSimulada('20:45:00'),
        consumo_ar_kwh: 45.0,
        consumo_pcs_kwh: 34.0,
        tensao_volts: 244.8
      },
      4: {
        titulo: '04 • Subtensão (< 215V)',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 2,
        data_hora: dataSimulada('21:00:00'),
        consumo_ar_kwh: 30.0,
        consumo_pcs_kwh: 28.0,
        tensao_volts: 207.5
      },
      5: {
        titulo: '05 • Aumento Brusco de Energia na Sala',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
        data_hora: dataSimulada('20:50:00'),
        consumo_ar_kwh: 54.0,
        consumo_pcs_kwh: 46.0,
        tensao_volts: 226.5
      },
      6: {
        titulo: `06 • Fechamento Mensal da Sala (Mês ${NOMES_MESES[mesEscolhido]})`,
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
        data_hora: dataSimulada('19:00:00'),
        consumo_ar_kwh: 48.5,
        consumo_pcs_kwh: 39.5,
        tensao_volts: 222.0
      },
      7: {
        titulo: '07 • Simulação em Sala Selecionada Manualmente',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
        data_hora: dataSimulada('21:10:00'),
        consumo_ar_kwh: 41.2,
        consumo_pcs_kwh: 35.8,
        tensao_volts: 223.1
      },
      8: {
        titulo: '08 • Pico de Computadores Ociosos',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 1,
        data_hora: dataSimulada('23:30:00'),
        consumo_ar_kwh: 14.0,
        consumo_pcs_kwh: 78.5,
        tensao_volts: 220.0
      },
      9: {
        titulo: '09 • Sobrecarga Térmica de Ar-Condicionado',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
        data_hora: dataSimulada('14:00:00'),
        consumo_ar_kwh: 84.0,
        consumo_pcs_kwh: 29.0,
        tensao_volts: 225.2
      },
      10: {
        titulo: '10 • Evento de Corte de Energia Crítica',
        id_medidor: idSetorEscolhido,
        id_shelly: idSetorEscolhido,
        id_tarifa: 3,
        data_hora: dataSimulada('21:20:00'),
        consumo_ar_kwh: 82.0,
        consumo_pcs_kwh: 52.0,
        tensao_volts: 238.5
      }
    };

    const c = cenarios[testeId];
    if (!c) {
      return res.status(400).json({ ok: false, erro: 'Cenário de teste inválido (use de 1 a 10).' });
    }

    const consumoTotal = Number((c.consumo_ar_kwh + c.consumo_pcs_kwh).toFixed(2));

    await queryAsync(
      `INSERT INTO leitura_consumo
       (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, consumo_ar_kwh, consumo_pcs_kwh, tensao_volts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [c.id_medidor, c.id_shelly, c.id_tarifa, c.data_hora, consumoTotal, c.consumo_ar_kwh, c.consumo_pcs_kwh, c.tensao_volts]
    );
global.__testesCriados = global.__testesCriados || [];
    global.__testesCriados.push({
      id_medidor: c.id_medidor,
      data_hora: c.data_hora,
      consumo_kwh: consumoTotal
    });
    let corteCriticoInfo = null;
    if (testeId === 10) {
      const [sala] = await queryAsync('SELECT nome_bloco FROM setor_ambiente WHERE id_setor = ?', [c.id_medidor]);
      const nomeSala = sala ? sala.nome_bloco : `Sala ${100 + c.id_medidor}`;
      const obs = `Corte crítico acionado após teste 10 na ${nomeSala}.`;
      await queryAsync(
        `INSERT INTO log_corte_programado
         (horario_corte, data_execucao, salas_afetadas, economia_estimada_kwh, modo_execucao, observacao)
         VALUES (DATE_FORMAT(NOW(), '%H:%i'), NOW(), 1, 42.80, 'CORTE_CRITICO', ?)`,
        [obs]
      );
      corteCriticoInfo = { nome_sala: nomeSala, observacao: obs };
    }

    const [alertasCount] = await queryAsync('SELECT COUNT(*) AS total_alertas FROM alerta_anomalia');

    res.json({
      ok: true,
      cenario: c.titulo,
      id_setor: c.id_medidor,
      consumo_kwh: consumoTotal,
      consumo_ar_kwh: c.consumo_ar_kwh,
      consumo_pcs_kwh: c.consumo_pcs_kwh,
      tensao_volts: c.tensao_volts,
      total_alertas: alertasCount.total_alertas,
      corte_critico: corteCriticoInfo
    });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});
app.post('/api/limpar-testes', async (req, res) => {
  try {
   
   await queryAsync(
      `DELETE FROM alerta_anomalia
       WHERE DATE(data_hora) IN (CURDATE(), '2026-11-28', '2026-11-27', '2026-11-18', '2026-11-15', '2026-09-16', '2026-05-01', '2026-01-09')
          OR descricao_anomalia LIKE '%— verificar registro no trigger.%'
          OR descricao_anomalia LIKE '%Corte crítico acionado na%'
          OR descricao_anomalia LIKE '%Desperdício elevado em%'
          OR descricao_anomalia LIKE '%Sobretensão (%'
          OR descricao_anomalia LIKE '%PCs ociosos de madrugada%'
          OR descricao_anomalia LIKE '%Subtensão crítica na rede%'
          OR descricao_anomalia LIKE '%Sobretensão crítica detectada%'
          OR descricao_anomalia LIKE '%Consumo crítico acima do padrão diário%'`
    );

    await queryAsync(
   `DELETE FROM log_corte_programado
    WHERE DATE(data_execucao) IN (CURDATE(), '2026-11-28')
       OR modo_execucao IN ('MANUAL_23H', 'CORTE_CRITICO')`
 );

    await queryAsync(
   `DELETE FROM leitura_consumo
    WHERE DATE(data_hora) IN (CURDATE(), '2026-11-28')`
 );

    const [alertasCount] = await queryAsync('SELECT COUNT(*) AS total_alertas FROM alerta_anomalia');

    res.json({
      ok: true,
      total_alertas: alertasCount.total_alertas
    });
  } catch (err) {
    res.status(500).json({ ok: false, erro: err.message });
  }
});
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`🚀 Sistema VoltIQ rodando em: http://localhost:${PORT}`);
});
