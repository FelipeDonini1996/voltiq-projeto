USE voltiq_db;

-- =========================================================================
-- QUERY 3: TESTE DE SOBRETENSÃO NA REDE (> 235V)
-- O que este teste prova na apresentação:
-- Mesmo com consumo moderado (360.00 kWh), uma tensão de 246.0 V fora da
-- faixa segura de 215V–235V já representa risco de queima/sobretensão e
-- dispara o alerta automático na tabela 'alerta_anomalia'.
-- =========================================================================
INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, tensao_volts)
VALUES (1, 1, 1, NOW(), 360.00, 246.0);