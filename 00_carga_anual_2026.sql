-- ==========================================================
-- CARGA DE DADOS ANUAL VOLTIQ (JANEIRO A DEZEMBRO DE 2026)
-- 30 Salas | Ar-Condicionado x Computadores | Tabela de Soluções
-- ==========================================================
USE voltiq_db;

-- 1. Campus, Fonte, Gestor e Tarifas
INSERT INTO campus_localidade (nome, endereco, cnpj)
VALUES ('Universidade Anhembi Morumbi - Campus Mooca', 'Rua Dr. Almeida Lima, 1134 - Mooca, São Paulo - SP', '62.596.408/0001-25');

INSERT INTO fonte_geracao (id_campus, tipo, capacidade_geracao)
VALUES (1, 'Rede Concessionária Enel + Subestação Campus', 500.0);

INSERT INTO usuario_gestor (id_campus, nome, cargo, email)
VALUES (1, 'Gestor Campus Mooca', 'Coordenador de Infraestrutura', 'gestor.mooca@voltiq.edu.br');

INSERT INTO tarifa_energia (tipo_bandeira, valor_kwh, horario_pico) VALUES
('Verde (Fora de Pico)', 0.72, FALSE),
('Amarela (Intermediária)', 0.84, FALSE),
('Vermelha (Horário de Pico)', 0.95, TRUE);

-- 2. Tabela de Soluções (para a aba Soluções no painel)
INSERT INTO solucao_energetica (categoria_problema, diagnostico, acao_recomendada, economia_estimada, prioridade) VALUES
('Ar-Condicionado', 'Equipamentos ligados em temperatura muito baixa (17°C) ou após o fim das aulas.', 'Padronizar setpoint em 23°C e acionar desligamento automático via relé às 23:00.', '18% a 25% / mês', 'ALTA'),
('Computadores Ociosos', 'Laboratórios com até 28 PCs ligados sem alunos presentes entre turnos ou de madrugada.', 'Ativar política GPO de suspensão após 15 min ociosos e corte programado às 23:00.', '12% a 18% / mês', 'ALTA'),
('Pico Noturno / Horário de Ponta', 'Concentração de carga térmica e computacional entre 19h e 22h com tarifa de pico.', 'Escalonar ligamento dos aparelhos de ar-condicionado 15 min antes e monitorar demanda.', '8% a 12% / mês', 'MÉDIA'),
('Sobretensão (> 235V)', 'Picos de tensão na rede elétrica com risco de queima de fontes de PCs e compressores.', 'Acionar manutenção predial para ajuste de tap do transformador e proteção DPS.', 'Previne queima', 'CRÍTICA'),
('Subtensão (< 215V)', 'Queda de tensão indicando sobrecarga no circuito ou mau contato em disjuntores.', 'Balancear as fases L1/L2/L3 usando as leituras do Shelly Pro 3EM e revisar conexões.', 'Previne falhas', 'CRÍTICA'),
('Desperdício em Fins de Semana', 'Salas consumindo energia em sábados/domingos sem grade letiva agendada.', 'Aplicar bloqueio de carga não essencial nos fins de semana com liberação sob demanda.', '10% a 15% / mês', 'MÉDIA');

-- 3. Procedure para criar as 30 salas + 1 ano inteiro (2026)
DROP PROCEDURE IF EXISTS sp_popular_voltiq_2026;
DELIMITER $$
CREATE PROCEDURE sp_popular_voltiq_2026()
BEGIN
    DECLARE v_sala INT DEFAULT 1;
    DECLARE v_data DATE DEFAULT '2026-01-01';
    DECLARE v_mes INT;
    DECLARE v_dia_sem INT;
    DECLARE v_fator_mes FLOAT;
    DECLARE v_fator_ar FLOAT;
    DECLARE v_fator_sala FLOAT;
    DECLARE v_ar FLOAT;
    DECLARE v_pcs FLOAT;
    DECLARE v_total FLOAT;
    DECLARE v_tensao FLOAT;
    DECLARE v_tarifa INT;

    -- Criar 30 salas, sensores, medidores e equipamentos
    WHILE v_sala <= 30 DO
        INSERT INTO setor_ambiente (id_campus, nome_bloco, capacidade_pessoas)
        VALUES (1, CONCAT('Laboratório Sala ', 100 + v_sala), 35);

        INSERT INTO sensor_shelly_pro_3em (id_fonte, mac_address, ip_local, fases_monitoradas, status_sinal)
        VALUES (1, CONCAT('A8:03:2A:10:00:', LPAD(HEX(v_sala), 2, '0')), CONCAT('192.168.10.', 100 + v_sala), 'Trifásico ABC', 'ONLINE');

        INSERT INTO medidor_iot (id_setor, id_shelly, numero_serie, status_operacao)
        VALUES (v_sala, v_sala, CONCAT('SH3EM-MOOCA-', LPAD(v_sala, 3, '0')), 'ATIVO');

        INSERT INTO equipamento_critico (id_setor, tipo_equipamento, potencia_watts, status_operacional) VALUES
        (v_sala, 'Ar-Condicionado Split 24000 BTUs (x2)', 4400, 'ATIVO'),
        (v_sala, 'Estações de Trabalho / Computadores (28 PCs)', 4200, 'ATIVO');

        SET v_sala = v_sala + 1;
    END WHILE;

    -- Popular leituras de 01/01/2026 até 31/12/2026
    WHILE v_data <= '2026-12-31' DO
        SET v_mes = MONTH(v_data);
        SET v_dia_sem = DAYOFWEEK(v_data); -- 1=Dom, 7=Sab

        -- Sazonalidade mensal realista (Férias em Jan e Jul; Calor forte em Fev, Mar, Out, Nov)
        SET v_fator_mes = CASE v_mes
            WHEN 1 THEN 0.42  -- Férias de verão
            WHEN 2 THEN 0.92
            WHEN 3 THEN 1.15  -- Calor + início forte de aulas
            WHEN 4 THEN 1.05
            WHEN 5 THEN 0.96
            WHEN 6 THEN 0.88  -- Mais frio
            WHEN 7 THEN 0.45  -- Férias de julho
            WHEN 8 THEN 0.98
            WHEN 9 THEN 1.06
            WHEN 10 THEN 1.18 -- Calor intenso + aulas cheias
            WHEN 11 THEN 1.22 -- Mês de maior gasto (provas + calor)
            WHEN 12 THEN 0.72 -- Encerramento semestre
            ELSE 1.0
        END;

        -- Peso do Ar-Condicionado varia conforme estação do ano
        SET v_fator_ar = CASE
            WHEN v_mes IN (1, 2, 3, 10, 11, 12) THEN 0.60 -- Meses quentes: Ar puxa mais
            WHEN v_mes IN (6, 7, 8) THEN 0.44             -- Meses frios: PCs puxam mais
            ELSE 0.54
        END;

        SET v_sala = 1;
        WHILE v_sala <= 30 DO
            -- Perfil leve de diferença entre salas (salas 105, 114, 115 gastam um pouco mais)
            SET v_fator_sala = 0.88 + ((v_sala % 7) * 0.04) + (IF(v_sala IN (5, 14, 15), 0.14, 0));

            IF v_dia_sem = 1 THEN
                -- Domingo: consumo residual baixo
                SET v_ar = ROUND((1.5 + RAND() * 1.5) * v_fator_sala, 2);
                SET v_pcs = ROUND((3.0 + RAND() * 2.0) * v_fator_sala, 2);
                SET v_tarifa = 1;
            ELSEIF v_dia_sem = 7 THEN
                -- Sábado: meio período
                SET v_total = (22 + RAND() * 8) * v_fator_mes * v_fator_sala;
                SET v_ar = ROUND(v_total * v_fator_ar, 2);
                SET v_pcs = ROUND(v_total - v_ar, 2);
                SET v_tarifa = 2;
            ELSE
                -- Segunda a Sexta (~50 a 72 kWh/dia => ~330 a 360 kWh/semana)
                SET v_total = (54 + RAND() * 14) * v_fator_mes * v_fator_sala;
                SET v_ar = ROUND(v_total * (v_fator_ar + (RAND() * 0.08 - 0.04)), 2);
                SET v_pcs = ROUND(v_total - v_ar, 2);
                SET v_tarifa = 3;
            END IF;

            SET v_total = ROUND(v_ar + v_pcs, 2);
            SET v_tensao = ROUND(218 + (RAND() * 12), 1);

            -- Na última semana de novembro/2026 (23 a 27/11), registra por turnos para o gráfico Diário detalhado
            IF v_data BETWEEN '2026-11-23' AND '2026-11-27' THEN
                INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, consumo_ar_kwh, consumo_pcs_kwh, tensao_volts) VALUES
                (v_sala, v_sala, 1, CONCAT(v_data, ' 09:00:00'), ROUND(v_total * 0.28, 2), ROUND(v_ar * 0.25, 2), ROUND(v_pcs * 0.31, 2), v_tensao),
                (v_sala, v_sala, 2, CONCAT(v_data, ' 14:00:00'), ROUND(v_total * 0.34, 2), ROUND(v_ar * 0.38, 2), ROUND(v_pcs * 0.30, 2), v_tensao),
                (v_sala, v_sala, 3, CONCAT(v_data, ' 20:00:00'), ROUND(v_total * 0.33, 2), ROUND(v_ar * 0.32, 2), ROUND(v_pcs * 0.34, 2), v_tensao),
                (v_sala, v_sala, 1, CONCAT(v_data, ' 23:30:00'), ROUND(v_total * 0.05, 2), ROUND(v_ar * 0.05, 2), ROUND(v_pcs * 0.05, 2), v_tensao);
            ELSE
                INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, consumo_ar_kwh, consumo_pcs_kwh, tensao_volts)
                VALUES (v_sala, v_sala, v_tarifa, CONCAT(v_data, ' 19:00:00'), v_total, v_ar, v_pcs, v_tensao);
            END IF;

            SET v_sala = v_sala + 1;
        END WHILE;

        SET v_data = DATE_ADD(v_data, INTERVAL 1 DAY);
    END WHILE;

    -- Inserir 2 anomalias históricas iniciais (para o painel já abrir com 2 alertas reais)
    INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, consumo_ar_kwh, consumo_pcs_kwh, tensao_volts)
    VALUES (14, 14, 3, '2026-11-18 21:40:00', 148.50, 98.20, 50.30, 244.8);

    INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
    VALUES (14, 14, '2026-11-18 21:40:00', 'Sobretensão (244.8V) + Pico de Ar-Condicionado (98.2 kWh) na Sala 114', 'CRÍTICO');

    INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, consumo_ar_kwh, consumo_pcs_kwh, tensao_volts)
    VALUES (5, 5, 3, '2026-11-15 03:15:00', 132.40, 44.10, 88.30, 219.2);

    INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
    VALUES (5, 5, '2026-11-15 03:15:00', 'PCs ociosos de madrugada (88.3 kWh) na Sala 105 após horário de corte', 'ALTO');
END$$
DELIMITER ;

CALL sp_popular_voltiq_2026();
DROP PROCEDURE sp_popular_voltiq_2026;