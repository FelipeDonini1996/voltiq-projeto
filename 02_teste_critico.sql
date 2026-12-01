USE voltiq_db;

-- =========================================================================
-- QUERY 2: TESTE DE ANOMALIA CRÍTICA (DISPARA A TRIGGER AUTOMATICAMENTE)
-- O que este teste prova na apresentação:
-- 1. Consumo de 640.00 kWh ultrapassa o limite de alerta (>= 450 kWh) e
--    entra na faixa crítica (>= 600 kWh).
-- 2. Tensão de 207.0 V fica abaixo da faixa segura (215V a 235V), indicando
--    queda de tensão / sobrecarga na rede.
-- 3. A Trigger 'trg_anomalia_leitura_consumo' grava o alerta em
--    'alerta_anomalia' automaticamente após o INSERT.
-- =========================================================================
INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, tensao_volts)
VALUES (1, 1, 1, NOW(), 640.00, 207.0);

-- Conferência na tabela de alertas gerados pela Trigger (selecione estas linhas para rodar)
SELECT id_alerta, id_medidor, data_hora, nivel_critico, descricao_anomalia
FROM alerta_anomalia
ORDER BY id_alerta DESC
LIMIT 3;