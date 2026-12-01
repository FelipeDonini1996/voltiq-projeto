let todasSalas = [];
let graficoDinamico = null;
let graficoMensalMedio = null;

let estadoGrafico = {
  periodo: 'mensal',
  id_setor: '',
  mes: 11,
  dia: 1,
  serie: 'ambos'
};

function atualizarOpcoesDias(mes, diaDesejado = null) {
  const selectDia = document.getElementById('grafico-dia');
  if (!selectDia) return;

  const totalDias = new Date(2026, Number(mes), 0).getDate();
  const alvo = Math.min(Number(diaDesejado || estadoGrafico.dia || 1), totalDias);

  let html = '';
  for (let d = 1; d <= totalDias; d++) {
    const rotulo = String(d).padStart(2, '0');
    html += `<option value="${d}" ${d === alvo ? 'selected' : ''}>Dia ${rotulo}</option>`;
  }
  selectDia.innerHTML = html;
  estadoGrafico.dia = alvo;
}
// ==========================================================
// LOGIN E NAVEGAÇÃO ENTRE ABAS
// ==========================================================
function iniciarSessao(nomeGestor) {
  sessionStorage.setItem('voltiq_gestor', nomeGestor);
  document.getElementById('gestor-info').textContent = `Gestor: ${nomeGestor}`;
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  carregarTudo();
  atualizarOpcoesDias(estadoGrafico.mes, estadoGrafico.dia);
}

document.getElementById('btn-entrar').addEventListener('click', () => {
  const nome = document.getElementById('input-gestor').value.trim() || 'gestor.mooca';
  iniciarSessao(nome);
});

document.getElementById('btn-sair').addEventListener('click', () => {
  sessionStorage.removeItem('voltiq_gestor');
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
});
document.getElementById('btn-limpar-testes')?.addEventListener('click', async () => {
  try {
    const resp = await fetch('/api/limpar-testes', { method: 'POST' });
    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      throw new Error(data.erro || 'Falha ao limpar testes');
    }
    window.__simuladosSessao = [];
    if (typeof carregarTudo === 'function') {
      await carregarTudo();
    }
  } catch (err) {
    console.error('Erro ao limpar testes:', err);
  }
});
const metaAbas = {
  'visao-geral': ['Visão Geral do Gestor', 'Base anual 2026 • 30 salas • Trigger ativa no MySQL'],
  'graficos': ['Gráficos Dinâmicos', 'Filtre por Diário, Semanal, Mensal ou Anual e por Sala'],
  'salas': ['Consumo por Sala & Busca', 'Pesquise qualquer uma das 30 salas e veja dia, semana, mês e ano'],
  'ar-pcs': ['Ar-Condicionado vs. Computadores', 'Veja quanto cada carga gasta por sala e qual pesa mais'],
  'mensal-solucoes': ['Meses por Nome & Soluções', 'Média mensal, maior/menor mês de 2026 e plano de ação'],
  'cortes': ['Corte Programado 23:00 & Corte Crítico', 'Execução e histórico de contenção energética'],
  'sobre': ['Sobre o Projeto VoltIQ', 'Arquitetura, sensores Shelly Pro 3EM e automação']
};

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.getElementById(`tab-${tab}`).classList.add('active');

    const [titulo, sub] = metaAbas[tab] || ['VoltIQ', ''];
    document.getElementById('titulo-aba').textContent = titulo;
    document.getElementById('subtitulo-aba').textContent = sub;

    if (tab === 'graficos') carregarGraficoDinamico();
    if (tab === 'mensal-solucoes') carregarMesesESolucoes();
    const wrapperTestes = document.getElementById('test-menu-wrapper');
    if (wrapperTestes) {
      wrapperTestes.style.display = tab === 'cortes' ? '' : 'none';
    }
  });
});

// ==========================================================
// BOTÃO DE 10 TESTES (HOVER + CLIQUE)
// ==========================================================
const testWrapper = document.getElementById('test-menu-wrapper');
document.getElementById('btn-testes').addEventListener('click', (e) => {
  e.stopPropagation();
  testWrapper.classList.toggle('open');
});

document.addEventListener('click', () => {
  testWrapper.classList.remove('open');
});

document.querySelectorAll('.test-item').forEach((item) => {
  item.addEventListener('click', async () => {
    const testeId = Number(item.dataset.test);
    const idSetor = Number(document.getElementById('sim-sala').value || 1);
    const mes = Number(document.getElementById('sim-mes').value || 11);
    const dia = Number(document.getElementById('sim-dia')?.value || 27);

    testWrapper.classList.remove('open');
    mostrarFeedback(`⏳ Executando ${item.textContent}...`);

    try {
      const resp = await fetch('/api/simular-teste', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teste_id: testeId, id_setor: idSetor, mes, dia })
      });
      const data = await resp.json();
      if (!data.ok) throw new Error(data.erro || 'Falha ao simular');

      const extra = data.corte_critico ? ` | ${data.corte_critico.observacao}` : '';
      mostrarFeedback(
        `✅ ${data.cenario} (Sala ${100 + data.id_setor}): Total ${data.consumo_kwh} kWh [Ar: ${data.consumo_ar_kwh} | PCs: ${data.consumo_pcs_kwh}] • Tensão ${data.tensao_volts}V • Alertas: ${data.total_alertas}${extra}`
      );
      const destinoBox = document.getElementById('destino-teste-box');
      const destinoTexto = document.getElementById('destino-teste-texto');
      const ultimaHoraEl = document.getElementById('ultima-acao-hora');
      if (destinoBox && destinoTexto) {
        const tabelas = ['leitura_consumo'];
        if (data.corte_critico) tabelas.push('log_corte_programado');
        if (Number(data.total_alertas || 0) > 0) tabelas.push('alerta_anomalia (verifique se houve novo alerta)');
        const diaFmt = String(dia).padStart(2, '0');
        const mesFmt = String(mes).padStart(2, '0');
        destinoTexto.textContent = `Cenário: ${data.cenario || testeId} | Sala ID: ${data.id_setor || idSetor} | Data simulada: ${diaFmt}/${mesFmt}/2026 | Gravado em: ${tabelas.join(' + ')}`;
        destinoBox.style.display = 'block';
      }
      if (ultimaHoraEl) {
        ultimaHoraEl.textContent = `Executado em: ${new Date().toLocaleString('pt-BR')}`;
      }
     const tensaoNum = Number(data.tensao_volts || 220);
        const consumoNum = Number(data.consumo_kwh || 0);
        const disparouTrigger = Boolean(data.corte_critico) || tensaoNum > 235 || tensaoNum < 215 || consumoNum > 110;
        const diaSim = String(dia).padStart(2, '0');
        const mesSim = String(mes).padStart(2, '0');
        const salaSim = `Laboratório Sala ${100 + (data.id_setor || idSetor)}`;
        const dataSimFmt = `${diaSim}/${mesSim}/2026`;

        if (!disparouTrigger) {
          window.__simuladosSessao.push({
            ts: Date.now(),
            nivel: 'NORMAL',
            sala: salaSim,
            dataSimuladaFmt: dataSimFmt,
            descricao: `${data.cenario || `Teste ${testeId}`}: leitura dentro da normalidade (${consumoNum} kWh, ${tensaoNum}V).`
          });
        } else {
          window.__simuladosSessao.push({
            ts: Date.now(),
            nivel: 'CRÍTICO',
            sala: salaSim,
            dataSimuladaFmt: dataSimFmt,
            descricao: `${data.cenario || `Teste ${testeId}`}: anomalia detectada (${consumoNum} kWh, ${tensaoNum}V) — verificar registro no trigger.`
          });
        }
      await carregarTudo();
    } catch (err) {
      mostrarFeedback(`❌ Erro no teste: ${err.message}`);
    }
  });
});

function mostrarFeedback(texto) {
  const banner = document.getElementById('feedback-banner');
  banner.textContent = texto;
  banner.classList.remove('hidden');
}

// ==========================================================
// CARREGAMENTO DE DADOS DO BACKEND
// ==========================================================
async function carregarStatus() {
  try {
    const r = await fetch('/api/status');
    const d = await r.json();
    const el = document.getElementById('status-db');
    if (d.online) {
      el.textContent = `● MySQL Online (${d.total_leituras} reg.)`;
      el.style.color = '#22c55e';
    }
  } catch {
    const el = document.getElementById('status-db');
    el.textContent = '● Offline';
    el.style.color = '#ef4444';
  }
}

async function carregarVisaoGeral() {
 const selTelemetria = document.getElementById('filtro-sala-telemetria');
  const salaEscolhida = selTelemetria ? selTelemetria.value : '';
  const urlVisao = salaEscolhida ? `/api/visao-geral?sala=${encodeURIComponent(salaEscolhida)}` : '/api/visao-geral';
  const r = await fetch(urlVisao);
  const d = await r.json();
  const k = d.kpis;

  document.getElementById('kpi-consumo').textContent = `${Number(k.consumo_total_kwh).toLocaleString('pt-BR')} kWh`;
  document.getElementById('kpi-leituras').textContent = `${Number(k.total_leituras).toLocaleString('pt-BR')} leituras no MySQL`;
  document.getElementById('kpi-gasto').textContent = `R$ ${Number(k.gasto_total_reais).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

  const maiorCarga = k.consumo_ar_kwh >= k.consumo_pcs_kwh ? 'Ar-Condicionado' : 'Computadores';
  document.getElementById('kpi-vilao').textContent = maiorCarga;
  document.getElementById('kpi-ar-pcs-resumo').textContent =
    `Ar: ${Number(k.consumo_ar_kwh).toLocaleString('pt-BR')} kWh • PCs: ${Number(k.consumo_pcs_kwh).toLocaleString('pt-BR')} kWh`;

  document.getElementById('kpi-alertas').textContent = `${k.total_alertas} alertas`;
  document.getElementById('kpi-salas-criticas').textContent = `${k.salas_sobrecarga} salas com pico/alerta`;

  const maxConsumo = d.topSalas.length ? Math.max(...d.topSalas.map((s) => Number(s.consumo_kwh))) : 1;
  document.getElementById('top-salas-lista').innerHTML = d.topSalas
    .map((s) => {
      const pct = Math.min(100, (Number(s.consumo_kwh) / (maxConsumo || 1)) * 100);
      return `
        <div class="rank-row">
          <div class="rank-top">
            <span>${s.nome_bloco}</span>
            <strong>${Number(s.consumo_kwh).toLocaleString('pt-BR')} kWh</strong>
          </div>
          <div class="rank-bar-bg"><div class="rank-bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join('');

  const agora = new Date();
      const horaAtualStr = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const dataAtualStr = agora.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

      document.getElementById('tabela-ultimas-leituras').innerHTML = d.ultimasLeituras
        .map((l, idx) => {
          const dt = new Date(l.data_hora);
          const dataValida = !isNaN(dt.getTime());
          const dataLinha = dataValida
            ? dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
            : String(l.data_hora || '');
          const dtExibida = idx < 3 ? `${dataAtualStr}, ${horaAtualStr}` : `${dataLinha}, 19:00`;
          return `
            <tr>
              <td>${dtExibida}</td>
              <td>${l.nome_bloco}</td>
              <td><strong>${Number(l.consumo_kwh).toFixed(1)}</strong> kWh</td>
              <td>${Number(l.consumo_ar_kwh).toFixed(1)} / ${Number(l.consumo_pcs_kwh).toFixed(1)}</td>
              <td>${Number(l.tensao_volts).toFixed(1)} V</td>
            </tr>
          `;
        })
        .join('');
}
const btnAtualizarLeituras = document.getElementById('btn-atualizar-leituras');
if (btnAtualizarLeituras) {
  btnAtualizarLeituras.addEventListener('click', async () => {
    const textoOriginal = btnAtualizarLeituras.textContent;
    btnAtualizarLeituras.disabled = true;
    btnAtualizarLeituras.textContent = 'Atualizando...';
    try {
      await carregarVisaoGeral();
      btnAtualizarLeituras.textContent = 'Atualizado!';
    } catch (e) {
      btnAtualizarLeituras.textContent = 'Erro';
    } finally {
      setTimeout(() => {
        btnAtualizarLeituras.textContent = textoOriginal;
        btnAtualizarLeituras.disabled = false;
      }, 1200);
    }
  });
}
const filtroSalaTelemetria = document.getElementById('filtro-sala-telemetria');
if (filtroSalaTelemetria) {
  fetch('/api/salas?busca=')
    .then((res) => res.json())
    .then((dados) => {
      (dados.salas || []).forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s.nome_bloco;
        opt.textContent = s.nome_bloco;
        filtroSalaTelemetria.appendChild(opt);
      });
    });

  filtroSalaTelemetria.addEventListener('change', () => carregarVisaoGeral());
}
async function carregarSalas(busca = '') {
  const r = await fetch(`/api/salas?busca=${encodeURIComponent(busca)}`);
  const d = await r.json();
  const salas = d.salas || [];

  if (!busca && todasSalas.length === 0) {
    todasSalas = salas;
    preencherSelectsSalas(salas);
  }

  document.getElementById('contador-salas').textContent = `${salas.length} sala(s)`;

  document.getElementById('tabela-salas').innerHTML = salas
    .map(
      (s) => `
      <tr>
        <td><strong>${s.nome_bloco}</strong></td>
        <td>${s.dia_kwh.toLocaleString('pt-BR')} kWh</td>
        <td>${s.semana_kwh.toLocaleString('pt-BR')} kWh</td>
        <td>${s.mes_kwh.toLocaleString('pt-BR')} kWh</td>
        <td><strong>${s.ano_kwh.toLocaleString('pt-BR')} kWh</strong></td>
        <td>Ar: ${s.ar_kwh.toLocaleString('pt-BR')} | PCs: ${s.pcs_kwh.toLocaleString('pt-BR')} (${s.maior_vilao})</td>
        <td><button class="btn-sm" onclick="verSalaNoGrafico(${s.id_setor})">Ver Gráfico</button></td>
      </tr>
    `
    )
    .join('');

  renderizarArVsPcs(salas);
}

function preencherSelectsSalas(salas) {
  const simSala = document.getElementById('sim-sala');
  const grafSala = document.getElementById('grafico-sala');

  if (simSala) {
    simSala.innerHTML = salas.map((s) => `<option value="${s.id_setor}">${s.nome_bloco}</option>`).join('');
  }
  if (grafSala) {
    grafSala.innerHTML = '<option value="">Todas as Salas (Campus)</option>' +
      salas.map((s) => `<option value="${s.id_setor}">${s.nome_bloco}</option>`).join('');
  }
}

function verSalaNoGrafico(idSetor) {
  estadoGrafico.id_setor = String(idSetor);
  document.getElementById('grafico-sala').value = String(idSetor);
  document.querySelector('.nav-btn[data-tab="graficos"]').click();
}

let graficoArVsPcsInstancia = null;
const estadoArVsPcs = {
  periodo: 'mensal',
  mes: 11,
  dia: 1,
  idsSelecionados: [1, 2, 3, 4, 5],
  inicializado: false,
  catalogoSalas: []
};

function preencherDiasArVsPcs() {
  const selectDia = document.getElementById('arpcs-dia');
  if (!selectDia) return;
  const valorAtual = selectDia.value || String(estadoArVsPcs.dia);
  const diasNoMes = new Date(2026, estadoArVsPcs.mes, 0).getDate();
  selectDia.innerHTML = '';
  for (let d = 1; d <= diasNoMes; d++) {
    const opt = document.createElement('option');
    opt.value = String(d);
    opt.textContent = `Dia ${String(d).padStart(2, '0')}`;
    selectDia.appendChild(opt);
  }
  selectDia.value = Number(valorAtual) <= diasNoMes ? valorAtual : '1';
  estadoArVsPcs.dia = Number(selectDia.value) || 1;
}

function renderizarChipsSalasArVsPcs() {
  const container = document.getElementById('arpcs-salas-lista');
  if (!container) return;

  container.innerHTML = estadoArVsPcs.catalogoSalas
    .map((sala) => {
      const ativo = estadoArVsPcs.idsSelecionados.includes(Number(sala.id_setor));
      return `
        <button
          type="button"
          class="arpcs-chip ${ativo ? 'ativo' : ''}"
          data-id="${sala.id_setor}"
        >
          ${sala.nome_bloco}
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('.arpcs-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.id);
      if (estadoArVsPcs.idsSelecionados.includes(id)) {
        estadoArVsPcs.idsSelecionados = estadoArVsPcs.idsSelecionados.filter((x) => x !== id);
      } else {
        estadoArVsPcs.idsSelecionados.push(id);
      }
      renderizarChipsSalasArVsPcs();
      buscarEAtualizarArVsPcs();
    });
  });
}

function configurarControlesArVsPcs(salasCatalogo) {
  if (Array.isArray(salasCatalogo) && salasCatalogo.length) {
    estadoArVsPcs.catalogoSalas = salasCatalogo;
    if (!estadoArVsPcs.inicializado) {
      estadoArVsPcs.idsSelecionados = salasCatalogo.slice(0, 5).map((s) => Number(s.id_setor));
    }
  }

  preencherDiasArVsPcs();
  renderizarChipsSalasArVsPcs();

  if (estadoArVsPcs.inicializado) return;
  estadoArVsPcs.inicializado = true;

  document.querySelectorAll('#arpcs-periodo-btns .btn-filtro').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#arpcs-periodo-btns .btn-filtro').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      estadoArVsPcs.periodo = btn.dataset.periodo;

      const wrapMes = document.getElementById('arpcs-wrap-mes');
      const wrapDia = document.getElementById('arpcs-wrap-dia');
      if (wrapMes) wrapMes.style.display = estadoArVsPcs.periodo === 'total' ? 'none' : '';
      if (wrapDia) wrapDia.style.display = estadoArVsPcs.periodo === 'diario' ? '' : 'none';

      buscarEAtualizarArVsPcs();
    });
  });

  const selectMes = document.getElementById('arpcs-mes');
  if (selectMes) {
    selectMes.value = String(estadoArVsPcs.mes);
    selectMes.addEventListener('change', () => {
      estadoArVsPcs.mes = Number(selectMes.value) || 11;
      preencherDiasArVsPcs();
      buscarEAtualizarArVsPcs();
    });
  }

  const selectDia = document.getElementById('arpcs-dia');
  if (selectDia) {
    selectDia.addEventListener('change', () => {
      estadoArVsPcs.dia = Number(selectDia.value) || 1;
      buscarEAtualizarArVsPcs();
    });
  }

  const btnTodas = document.getElementById('arpcs-btn-todas');
  if (btnTodas) {
    btnTodas.addEventListener('click', () => {
      estadoArVsPcs.idsSelecionados = estadoArVsPcs.catalogoSalas.map((s) => Number(s.id_setor));
      renderizarChipsSalasArVsPcs();
      buscarEAtualizarArVsPcs();
    });
  }

  const btnTop5 = document.getElementById('arpcs-btn-top5');
  if (btnTop5) {
    btnTop5.addEventListener('click', () => {
      estadoArVsPcs.idsSelecionados = estadoArVsPcs.catalogoSalas.slice(0, 5).map((s) => Number(s.id_setor));
      renderizarChipsSalasArVsPcs();
      buscarEAtualizarArVsPcs();
    });
  }

  const btnLimpar = document.getElementById('arpcs-btn-limpar');
  if (btnLimpar) {
    btnLimpar.addEventListener('click', () => {
      estadoArVsPcs.idsSelecionados = [];
      renderizarChipsSalasArVsPcs();
      buscarEAtualizarArVsPcs();
    });
  }
}

function desenharGraficoArVsPcs(salas) {
  const canvas = document.getElementById('graficoArVsPcsCanvas');
  if (!canvas || typeof Chart === 'undefined') return;

  if (graficoArVsPcsInstancia) {
    graficoArVsPcsInstancia.destroy();
  }

  graficoArVsPcsInstancia = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: salas.map((s) => s.nome_bloco),
      datasets: [
        {
          label: 'Ar-Condicionado (kWh)',
          data: salas.map((s) => s.ar_kwh),
          backgroundColor: '#38bdf8',
          borderColor: '#38bdf8',
          borderWidth: 1
        },
        {
          label: 'Computadores (kWh)',
          data: salas.map((s) => s.pcs_kwh),
          backgroundColor: '#f5b700',
          borderColor: '#f5b700',
          borderWidth: 1
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#e2e8f0' } }
      },
      scales: {
        x: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(148,163,184,0.12)' } },
        y: { ticks: { color: '#cbd5e1' }, grid: { color: 'rgba(148,163,184,0.12)' } }
      }
    }
  });
}

function pintarVisaoArVsPcs(salas) {
  const somaAr = salas.reduce((acc, s) => acc + Number(s.ar_kwh || 0), 0);
  const somaPcs = salas.reduce((acc, s) => acc + Number(s.pcs_kwh || 0), 0);
  const somaTotal = salas.reduce((acc, s) => acc + Number(s.total_kwh || 0), 0);
  const somaReais = salas.reduce((acc, s) => acc + Number(s.gasto_reais || 0), 0);

  const pctAr = somaTotal > 0 ? Math.round((somaAr / somaTotal) * 100) : 0;
  const pctPcs = somaTotal > 0 ? Math.round((somaPcs / somaTotal) * 100) : 0;
  const quemPesaMais = somaAr >= somaPcs ? 'Ar-Condicionado' : 'Computadores';

  const mapaPeriodo = {
    diario: `Recorte Diário (Dia ${String(estadoArVsPcs.dia).padStart(2, '0')}/${String(estadoArVsPcs.mes).padStart(2, '0')}/2026)`,
    semanal: `Recorte Semanal (Semana 1 de ${String(estadoArVsPcs.mes).padStart(2, '0')}/2026)`,
    mensal: `Recorte Mensal (${String(estadoArVsPcs.mes).padStart(2, '0')}/2026)`,
    total: 'Recorte Total (Ano 2026)'
  };

  const elLegenda = document.getElementById('arpcs-legenda-periodo');
  if (elLegenda) elLegenda.textContent = mapaPeriodo[estadoArVsPcs.periodo] || 'Recorte Mensal';

  const elTotal = document.getElementById('arpcs-kpi-total');
  if (elTotal) elTotal.textContent = `${somaTotal.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh`;

  const elQtd = document.getElementById('arpcs-kpi-salas-qtd');
  if (elQtd) elQtd.textContent = `${salas.length} ${salas.length === 1 ? 'sala exibida' : 'salas exibidas'}`;

  const elAr = document.getElementById('arpcs-kpi-ar');
  if (elAr) elAr.textContent = `${somaAr.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh`;

  const elArPct = document.getElementById('arpcs-kpi-ar-pct');
  if (elArPct) elArPct.textContent = `${pctAr}% do consumo filtrado`;

  const elPcs = document.getElementById('arpcs-kpi-pcs');
  if (elPcs) elPcs.textContent = `${somaPcs.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh`;

  const elPcsPct = document.getElementById('arpcs-kpi-pcs-pct');
  if (elPcsPct) elPcsPct.textContent = `${pctPcs}% do consumo filtrado`;

  const elReais = document.getElementById('arpcs-kpi-reais');
  if (elReais) elReais.textContent = `R$ ${somaReais.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const elLider = document.getElementById('arpcs-kpi-lider');
  if (elLider) elLider.textContent = `Maior carga: ${quemPesaMais}`;

  const elDestaque = document.getElementById('ar-pcs-destaque');
  if (elDestaque) {
    if (!salas.length) {
      elDestaque.innerHTML = 'Nenhuma sala selecionada no momento. Clique em um chip de sala ou em <strong>Top 5</strong> / <strong>Todas</strong> para comparar.';
    } else {
      const topSala = salas[0];
      elDestaque.innerHTML = `
        <strong>Resumo (${mapaPeriodo[estadoArVsPcs.periodo]}):</strong>
        Nas <strong>${salas.length}</strong> salas comparadas, o <strong>Ar-Condicionado</strong> soma
        <strong>${somaAr.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh (${pctAr}%)</strong> e os
        <strong>Computadores</strong> somam <strong>${somaPcs.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh (${pctPcs}%)</strong>.
        Maior destaque no recorte: <strong>${topSala.nome_bloco}</strong> (${topSala.total_kwh.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh).
      `;
    }
  }

  const tbody = document.getElementById('tabela-ar-pcs');
  if (tbody) {
    tbody.innerHTML = salas.length
      ? salas
          .map(
            (s) => `
              <tr>
                <td><strong>${s.nome_bloco}</strong></td>
                <td>${Number(s.ar_kwh).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh <span>(${s.pct_ar}%)</span></td>
                <td>${Number(s.pcs_kwh).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh <span>(${s.pct_pcs}%)</span></td>
                <td>${Number(s.diferenca_kwh).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kWh</td>
                <td>R$ ${Number(s.gasto_reais).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td><strong>${s.maior_vilao}</strong></td>
              </tr>
            `
          )
          .join('')
      : '<tr><td colspan="6">Selecione ao menos uma sala para visualizar a tabela comparativa.</td></tr>';
  }

  desenharGraficoArVsPcs(salas);
}

async function buscarEAtualizarArVsPcs() {
  if (!estadoArVsPcs.idsSelecionados.length) {
    pintarVisaoArVsPcs([]);
    return;
  }

  const params = new URLSearchParams({
    periodo: estadoArVsPcs.periodo,
    mes: String(estadoArVsPcs.mes),
    dia: String(estadoArVsPcs.dia),
    ids: estadoArVsPcs.idsSelecionados.join(',')
  });

  try {
    const resp = await fetch(`/api/ar-vs-pcs?${params.toString()}`);
    if (!resp.ok) throw new Error('Falha ao carregar /api/ar-vs-pcs');
    const dados = await resp.json();
    pintarVisaoArVsPcs(Array.isArray(dados.salas) ? dados.salas : []);
  } catch (err) {
    console.error('Erro em buscarEAtualizarArVsPcs:', err);
  }
}

function renderizarArVsPcs(salas) {
  if (Array.isArray(salas) && salas.length) {
    estadoArVsPcs.catalogoSalas = salas;
    if (!estadoArVsPcs.idsSelecionados.length) {
      estadoArVsPcs.idsSelecionados = salas.slice(0, 5).map((s) => Number(s.id_setor));
    }
  }
  configurarControlesArVsPcs(salas);
  buscarEAtualizarArVsPcs();
}

async function carregarGraficoDinamico() {
  const params = new URLSearchParams({
    periodo: estadoGrafico.periodo,
    mes: estadoGrafico.mes,
    dia: estadoGrafico.dia
  });
  if (estadoGrafico.id_setor) params.set('id_setor', estadoGrafico.id_setor);

  const r = await fetch(`/api/graficos?${params.toString()}`);
  const d = await pParseJsonSafe(r);
  if (!d) return;

  const res = d.resumo;
  document.getElementById('g-total').textContent = `${res.total_kwh.toLocaleString('pt-BR')} kWh`;
  document.getElementById('g-media').textContent = `${res.media_kwh.toLocaleString('pt-BR')} kWh`;
  document.getElementById('g-maior').textContent = res.maior_ponto ? `${res.maior_ponto.rotulo} (${res.maior_ponto.total_kwh})` : '—';
  document.getElementById('g-menor').textContent = res.menor_ponto ? `${res.menor_ponto.rotulo} (${res.menor_ponto.total_kwh})` : '—';

  document.getElementById('g-ar-detalhe').textContent = `${res.ar_kwh.toLocaleString('pt-BR')} kWh (${res.pct_ar}%)`;
  document.getElementById('g-pcs-detalhe').textContent = `${res.pcs_kwh.toLocaleString('pt-BR')} kWh (${res.pct_pcs}%)`;
  document.getElementById('g-reais-detalhe').textContent = `R$ ${res.gasto_reais.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

  const escopoNome = estadoGrafico.id_setor
    ? document.getElementById('grafico-sala').selectedOptions[0]?.textContent
    : 'o campus inteiro';

  document.getElementById('grafico-explicacao').textContent =
    `Na visão ${estadoGrafico.periodo.toUpperCase()} de ${escopoNome}, o ${res.maior_vilao} representa o maior peso do consumo (${res.maior_vilao === 'Ar-Condicionado' ? res.pct_ar : res.pct_pcs}%).`;

  const baseDados = Array.isArray(d.serie) && d.serie.length
  ? d.serie
  : (Array.isArray(d.pontos) ? d.pontos : []);
const labels = baseDados.map((x) => x.rotulo);
const isDiario = estadoGrafico.periodo === 'diario';
const estiloLinha = {
  tension: isDiario ? 0.35 : 0,
  pointRadius: isDiario ? 4 : 0,
  fill: false
};

const datasets = estadoGrafico.serie === 'total'
  ? [
      {
        label: 'Consumo Total (kWh)',
        data: baseDados.map((x) => x.total_kwh),
        backgroundColor: '#f5b700',
        borderColor: '#f5b700',
        borderWidth: 2,
        ...estiloLinha
      }
    ]
  : [
      {
        label: 'Ar-Condicionado (kWh)',
        data: baseDados.map((x) => x.ar_kwh),
        backgroundColor: '#38bdf8',
        borderColor: '#38bdf8',
        borderWidth: 2,
        ...estiloLinha
      },
      {
        label: 'Computadores (kWh)',
        data: baseDados.map((x) => x.pcs_kwh),
        backgroundColor: '#f5b700',
        borderColor: '#f5b700',
        borderWidth: 2,
        ...estiloLinha
      }
    ];

  const ctx = document.getElementById('graficoDinamicoCanvas').getContext('2d');
  if (graficoDinamico) graficoDinamico.destroy();
  graficoDinamico = new Chart(ctx, {
    type: estadoGrafico.periodo === 'diario' ? 'line' : 'bar',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#eef2f7' } } },
      scales: {
        x: { ticks: { color: '#94a3b8' }, grid: { color: '#263248' } },
        y: { ticks: { color: '#94a3b8' }, grid: { color: '#263248' } }
      }
    }
  });
}

async function pParseJsonSafe(resp) {
  try {
    return await resp.json();
  } catch {
    return null;
  }
}

async function carregarMesesESolucoes() {
  const r = await fetch('/api/meses-solucoes');
  const d = await r.json();

  document.getElementById('m-maior').textContent = d.mesMaisGasto
    ? `${d.mesMaisGasto.nome_mes} (${d.mesMaisGasto.total_kwh.toLocaleString('pt-BR')} kWh)`
    : '—';
  document.getElementById('m-menor').textContent = d.mesMenosGasto
    ? `${d.mesMenosGasto.nome_mes} (${d.mesMenosGasto.total_kwh.toLocaleString('pt-BR')} kWh)`
    : '—';
  document.getElementById('m-media').textContent = `${Number(d.mediaMensalCampus).toLocaleString('pt-BR')} kWh`;

  document.getElementById('tabela-meses').innerHTML = (d.meses || [])
    .map(
      (m) => `
      <tr>
        <td><strong>${m.nome_mes}</strong></td>
        <td>${m.total_kwh.toLocaleString('pt-BR')} kWh</td>
        <td>${m.ar_kwh.toLocaleString('pt-BR')} kWh</td>
        <td>${m.pcs_kwh.toLocaleString('pt-BR')} kWh</td>
        <td>R$ ${m.gasto_reais.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
        <td>${m.maior_carga}</td>
      </tr>
    `
    )
    .join('');

  document.getElementById('tabela-solucoes').innerHTML = (d.solucoes || [])
    .map(
      (s) => `
      <tr>
        <td><strong>${s.categoria_problema}</strong></td>
        <td>${s.diagnostico}</td>
        <td>${s.acao_recomendada}</td>
        <td>${s.economia_estimada}</td>
        <td>${s.prioridade}</td>
      </tr>
    `
    )
    .join('');

 document.getElementById('tabela-cortes').innerHTML = (d.cortes || [])
  .map((c) => {
    const dt = c.data_execucao ? new Date(c.data_execucao) : null;
    const dataHoraFmt = dt && !isNaN(dt)
      ? `${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
      : (c.horario_corte || '-');
    return `
      <tr>
        <td>${dataHoraFmt}</td>
        <td>${c.modo_execucao}</td>
        <td>${c.salas_afetadas}</td>
        <td>${Number(c.economia_estimada_kwh).toFixed(1)} kWh</td>
        <td>${c.observacao || ''}</td>
      </tr>
    `;
  })
  .join('');

 window.__simuladosSessao = window.__simuladosSessao || [];

document.getElementById('tabela-alertas').innerHTML = (() => {
  const alertasDb = (d.alertas || []).map((a) => {
    const dt = a.data_hora ? new Date(a.data_hora) : null;
    const dataHoraFmt = dt && !isNaN(dt)
      ? `${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
      : '';
    const nivelUpper = String(a.nivel_critico || 'ALERTA')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    const descUpper = String(a.descricao_anomalia || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    const isCritico =
      nivelUpper.includes('CRIT') ||
      nivelUpper.includes('ALTO') ||
      nivelUpper.includes('ERRO') ||
      descUpper.includes('SOBRETENSAO') ||
      descUpper.includes('SUBTENSAO') ||
      descUpper.includes('CRITIC');
    return {
      ts: dt && !isNaN(dt) ? dt.getTime() : 0,
      isCritico,
      badge: isCritico ? 'PROBLEMA MAIOR • TRIGGER' : 'ALERTA • TRIGGER',
      nivelTexto: a.nivel_critico || 'ALERTA',
      salaTexto: `${a.nome_bloco || `Medidor ${a.id_medidor}`}${dataHoraFmt ? `<br><small style="opacity:0.8">${dataHoraFmt}</small>` : ''}`,
      descricao: a.descricao_anomalia || ''
    };
  });

  const simuladosNormais = (window.__simuladosSessao || []).map((s) => {
    const ehCritico = String(s.nivel || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().includes('CRIT');
    return {
      ts: s.ts || Date.now(),
      isCritico: ehCritico,
      badge: ehCritico ? 'PROBLEMA MAIOR • SIMULADO' : 'NORMAL • SIMULADO',
      nivelTexto: s.nivel || 'NORMAL',
      salaTexto: `${s.sala}${s.dataSimuladaFmt ? `<br><small style="opacity:0.8">Simulado: ${s.dataSimuladaFmt}</small>` : ''}`,
      descricao: s.descricao
    };
  });

  const linhas = [...alertasDb, ...simuladosNormais].sort((a, b) => b.ts - a.ts);

  return linhas.map((item) => {
   const ehProblemaMaior = item.isCritico || String(item.badge || '').toUpperCase().includes('PROBLEMA MAIOR');
    const estiloLinha = ehProblemaMaior
      ? 'background: rgba(220, 38, 38, 0.24); border-left: 5px solid #ef4444;'
      : item.badge.startsWith('ALERTA')
        ? 'background: rgba(245, 158, 11, 0.16); border-left: 5px solid #f59e0b;'
        : 'background: rgba(34, 197, 94, 0.10); border-left: 5px solid #22c55e;';
    const corBadge = ehProblemaMaior
      ? '#f87171'
      : item.badge.startsWith('ALERTA')
        ? '#fbbf24'
        : '#4ade80';

    return `
      <tr style="${estiloLinha}">
        <td>
          <strong>${item.nivelTexto}</strong><br>
          <small style="color:${corBadge};font-weight:600;">${item.badge}</small>
        </td>
        <td>${item.salaTexto}</td>
        <td>${item.descricao}</td>
      </tr>
    `;
  }).join('');
})();

 const ctxM = document.getElementById('graficoMensalMedioCanvas').getContext('2d');
if (graficoMensalMedio) graficoMensalMedio.destroy();

const labelsMeses = (d.meses || []).map((m) => m.nome_mes);
const valoresMeses = (d.meses || []).map((m) => Number(m.total_kwh) || 0);

// Regressão linear simples (y = a + b*x) para a linha de tendência
const n = valoresMeses.length;
let linhaTendencia = [];
if (n >= 2) {
  let somaX = 0, somaY = 0, somaXY = 0, somaX2 = 0;
  for (let i = 0; i < n; i++) {
    const x = i + 1;
    const y = valoresMeses[i];
    somaX += x;
    somaY += y;
    somaXY += x * y;
    somaX2 += x * x;
  }
  const denom = (n * somaX2) - (somaX * somaX);
  const b = denom !== 0 ? ((n * somaXY) - (somaX * somaY)) / denom : 0;
  const a = (somaY - b * somaX) / n;
  linhaTendencia = valoresMeses.map((_, i) => Number((a + b * (i + 1)).toFixed(2)));
} else if (n === 1) {
  linhaTendencia = [valoresMeses[0]];
}

graficoMensalMedio = new Chart(ctxM, {
  type: 'bar',
  data: {
    labels: labelsMeses,
    datasets: [
      {
        label: 'Consumo Mensal (kWh)',
        data: valoresMeses,
        backgroundColor: '#f5b700',
        order: 2
      },
      {
        type: 'line',
        label: 'Linha de Tendência',
        data: linhaTendencia,
        borderColor: '#38bdf8',
        backgroundColor: '#38bdf8',
        borderWidth: 2.5,
        borderDash: [6, 4],
        pointRadius: 3,
        pointHoverRadius: 5,
        fill: false,
        tension: 0,
        order: 1
      }
    ]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { color: '#eef2f7' } } },
    scales: {
      x: { ticks: { color: '#94a3b8' }, grid: { color: '#263248' } },
      y: { ticks: { color: '#94a3b8' }, grid: { color: '#263248' } }
    }
  }
});
}

// ==========================================================
// EVENTOS DE FILTRO, BUSCA E CORTES
// ==========================================================
document.querySelectorAll('#periodo-buttons .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#periodo-buttons .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    estadoGrafico.periodo = btn.dataset.periodo;
    carregarGraficoDinamico();
  });
});

document.querySelectorAll('#serie-buttons .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#serie-buttons .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    estadoGrafico.serie = btn.dataset.serie;
    carregarGraficoDinamico();
  });
});

document.getElementById('grafico-sala').addEventListener('change', (e) => {
  estadoGrafico.id_setor = e.target.value;
  carregarGraficoDinamico();
});

document.getElementById('grafico-mes').addEventListener('change', (e) => {
  estadoGrafico.mes = Number(e.target.value);
  atualizarOpcoesDias(estadoGrafico.mes, estadoGrafico.dia);
  carregarGraficoDinamico();
});
document.getElementById('grafico-dia').addEventListener('change', (e) => {
  estadoGrafico.dia = Number(e.target.value);
  if (estadoGrafico.periodo === 'diario') {
    carregarGraficoDinamico();
  }
});

document.getElementById('input-busca-sala').addEventListener('input', (e) => {
  carregarSalas(e.target.value);
});



document.getElementById('btn-atualizar-leituras').addEventListener('click', carregarVisaoGeral);

document.getElementById('btn-corte-23h').addEventListener('click', async () => {
  const r = await fetch('/api/corte/23h', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modo: 'MANUAL_23H' })
  });
  const d = await r.json();
  if (d.ok) {
    mostrarFeedback(`🌙 ${d.observacao} Economia: ${d.economia_estimada_kwh} kWh.`);
    carregarMesesESolucoes();
  }
});

document.getElementById('btn-corte-critico').addEventListener('click', async () => {
  const idSetor = Number(document.getElementById('sim-sala').value || 14);
  const r = await fetch('/api/corte/critico', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_setor: idSetor })
  });
  const d = await r.json();
  if (d.ok) {
    mostrarFeedback(`🚨 ${d.observacao} Economia: ${d.economia_estimada_kwh} kWh.`);
    carregarTudo();
  }
});

async function carregarTudo() {
  await carregarStatus();
  await Promise.all([carregarVisaoGeral(), carregarSalas(), carregarMesesESolucoes()]);
  if (document.getElementById('tab-graficos').classList.contains('active')) {
    await carregarGraficoDinamico();
  }
}

const gestorSalvo = sessionStorage.getItem('voltiq_gestor');
if (gestorSalvo) {
  iniciarSessao(gestorSalvo);
}