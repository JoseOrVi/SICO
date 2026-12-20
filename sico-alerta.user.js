// ==UserScript==
// @name         SICO+ - ALERTA
// @namespace    http://tampermonkey.net/
// @version      7.9.7
// @description  SICO+ v7.9.7 - Botón repetir última búsqueda junto a +, alertas, semáforo y Telegram
// @match        *://www.brysonhillsperu.pe:8080/sistemadecontrol/*
// @updateURL    https://raw.githubusercontent.com/JoseOrVi/SICO/refs/heads/main/sico-alerta.user.js
// @downloadURL  https://raw.githubusercontent.com/JoseOrVi/SICO/refs/heads/main/sico-alerta.user.js
// @grant        GM_xmlhttpRequest
// @connect      docs.google.com
// @connect      googleusercontent.com
// @connect      api.telegram.org
// ==/UserScript==

(function() {
    'use strict';

    const VERSION_ACTUAL = 'SICO+ v7.9.7';
    const CSV_URL = 'https://docs.google.com/spreadsheets/d/1OiKBrjgOTj9IyWM-SWJeo-4u6_nnYNUuV8Mq8IwtVis/gviz/tq?tqx=out:csv';
    const TELEGRAM_TOKEN = '8851097774:AAELu-_TSiCE-rx3_da3PxtGR22hlhxg8pE';
    const TELEGRAM_CHAT_ID = '-1003929518182';

    const STORAGE_HISTORIAL = 'sico_plus_historial_v1';
    const MAX_HISTORIAL = 6;

    let listaRegistros = [];
    let sistemaApagado = false;
    let timeoutOcultarBusqueda = null;
    let timeoutAvisoFlash = null;

    function mostrarBannerVersion() {
        const prev = document.getElementById('sico-version-badge');
        if (prev) prev.remove();

        const banner = document.createElement('div');
        banner.id = 'sico-version-badge';
        banner.innerText = VERSION_ACTUAL;
        banner.style.cssText = [
            'position: fixed',
            'top: 6px',
            'left: 6px',
            'z-index: 99999999',
            'background-color: rgba(33, 33, 33, 0.88)',
            'color: #76FF03',
            'padding: 4px 9px',
            'font-size: 11.5px',
            'font-family: monospace, sans-serif',
            'font-weight: bold',
            'border-radius: 4px',
            'border-left: 3px solid #76FF03',
            'box-shadow: 0 2px 6px rgba(0,0,0,0.35)',
            'pointer-events: none',
            'transition: opacity 0.4s ease-in-out',
            'opacity: 1'
        ].join(';');

        document.body.appendChild(banner);

        setTimeout(() => {
            banner.style.opacity = '0';
            setTimeout(() => { banner.remove(); }, 400);
        }, 2200);
    }

    function normalizarCodigo(str) {
        if (!str) return '';
        return str.toString().toUpperCase().replace(/[^A-Z0-9]/g, '');
    }

    function normalizarTexto(str) {
        if (!str) return '';
        return str.toString().trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    function limpiarEspacios(str) {
        if (!str) return '';
        return str.toString().replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
    }

    function escaparHTML(texto) {
        if (!texto) return '';
        return texto.toString().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function leerHistorial() {
        try {
            const arr = JSON.parse(localStorage.getItem(STORAGE_HISTORIAL) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch (_) {
            return [];
        }
    }

    function guardarEnHistorial(valor) {
        const limpio = (valor || '').toString().trim().toUpperCase();
        if (limpio.length < 2) return;
        const actual = leerHistorial().filter(x => x !== limpio);
        actual.unshift(limpio);
        try {
            localStorage.setItem(STORAGE_HISTORIAL, JSON.stringify(actual.slice(0, MAX_HISTORIAL)));
        } catch (_) {}
        actualizarBotonRepetirHeader();
    }

    function obtenerControlesBusqueda() {
        const input = document.querySelector(
            'input[type="text"][placeholder*="buscar" i], input[type="text"][placeholder*="Texto" i], input[type="text"]'
        );
        const botones = Array.from(document.querySelectorAll('button, input[type="submit"], a.btn'));
        const btnBuscar = botones.find(el => /buscar/i.test((el.innerText || el.value || '').trim()));
        return { input, btnBuscar };
    }

    function ejecutarBusquedaRapida(texto) {
        const { input, btnBuscar } = obtenerControlesBusqueda();
        if (!input || !texto) return;
        input.value = texto;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        guardarEnHistorial(texto);
        if (btnBuscar) {
            btnBuscar.click();
        } else if (input.form) {
            input.form.submit();
        }
    }

    function encontrarBotonMasHeader() {
        const candidatos = Array.from(document.querySelectorAll('button, a, span'));
        return candidatos.find(el => {
            if (el.id === 'sico-btn-repetir-header') return false;
            const txt = (el.innerText || '').trim();
            const enHeaderVerde = el.closest('[class*="card-header"], [class*="panel-heading"], .box-header, header, .bg-success, [style*="background"]');
            const tieneIconoPlus = Boolean(el.querySelector && el.querySelector('.fa-plus, .bi-plus, svg'));
            return (txt === '+' || tieneIconoPlus) && (enHeaderVerde || el.offsetHeight <= 48);
        }) || null;
    }

    function toggleMenuHistorial(btnAncla) {
        let menu = document.getElementById('sico-menu-historial');
        if (menu) {
            menu.remove();
            return;
        }
        const items = leerHistorial();
        if (items.length === 0) return;

        menu = document.createElement('div');
        menu.id = 'sico-menu-historial';
        menu.style.cssText = [
            'position:fixed',
            'top:138px',
            'right:14px',
            'z-index:99999999',
            'background:#ffffff',
            'border:1px solid #1b5e20',
            'border-radius:8px',
            'padding:6px',
            'box-shadow:0 6px 18px rgba(0,0,0,0.35)',
            'display:flex',
            'flex-direction:column',
            'gap:4px',
            'min-width:130px'
        ].join(';');

        items.forEach(placa => {
            const itemBtn = document.createElement('button');
            itemBtn.type = 'button';
            itemBtn.textContent = `↺ ${placa}`;
            itemBtn.style.cssText = [
                'background:#f1f8e9',
                'color:#1b5e20',
                'border:1px solid #c5e1a5',
                'border-radius:5px',
                'padding:5px 10px',
                'font-weight:bold',
                'font-size:12px',
                'text-align:left',
                'cursor:pointer'
            ].join(';');
            itemBtn.addEventListener('click', () => {
                menu.remove();
                ejecutarBusquedaRapida(placa);
            });
            menu.appendChild(itemBtn);
        });

        document.body.appendChild(menu);
    }

    function actualizarBotonRepetirHeader() {
        const btnMas = encontrarBotonMasHeader();
        if (!btnMas || !btnMas.parentElement) return;

        const items = leerHistorial();
        const ultima = items[0] || '';

        let btn = document.getElementById('sico-btn-repetir-header');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'sico-btn-repetir-header';
            btn.type = 'button';
            btn.style.cssText = [
                'margin-right:6px',
                'padding:3px 8px',
                'font-size:11px',
                'font-weight:bold',
                'border-radius:5px',
                'border:1px solid rgba(255,255,255,0.75)',
                'background:rgba(0,0,0,0.28)',
                'color:#ffffff',
                'cursor:pointer',
                'white-space:nowrap',
                'vertical-align:middle'
            ].join(';');

            let pressTimer = null;
            btn.addEventListener('pointerdown', () => {
                pressTimer = setTimeout(() => {
                    pressTimer = null;
                    toggleMenuHistorial(btn);
                }, 450);
            });
            btn.addEventListener('pointerup', () => {
                if (pressTimer) {
                    clearTimeout(pressTimer);
                    pressTimer = null;
                    const actual = leerHistorial()[0];
                    if (actual) ejecutarBusquedaRapida(actual);
                }
            });
            btn.addEventListener('pointerleave', () => {
                if (pressTimer) {
                    clearTimeout(pressTimer);
                    pressTimer = null;
                }
            });

            btnMas.parentElement.insertBefore(btn, btnMas);
        }

        btn.textContent = ultima ? `↺ ${ultima}` : '↺ Hist.';
        btn.title = 'Toca para repetir última búsqueda; mantén pulsado para ver historial';
    }

    function engancharCapturaBusqueda() {
        const { input, btnBuscar } = obtenerControlesBusqueda();
        if (input && !input.dataset.sicoHistHook) {
            input.dataset.sicoHistHook = '1';
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') guardarEnHistorial(input.value);
            });
            if (input.form && !input.form.dataset.sicoFormHook) {
                input.form.dataset.sicoFormHook = '1';
                input.form.addEventListener('submit', () => guardarEnHistorial(input.value));
            }
        }
        if (btnBuscar && !btnBuscar.dataset.sicoBtnHook) {
            btnBuscar.dataset.sicoBtnHook = '1';
            btnBuscar.addEventListener('click', () => {
                if (input) guardarEnHistorial(input.value);
            });
        }
        actualizarBotonRepetirHeader();
    }

    function parsearLineaCSV(linea) {
        const resultado = [];
        let actual = '';
        let dentroComillas = false;
        for (let i = 0; i < linea.length; i++) {
            const c = linea[i];
            if (c === '"') {
                dentroComillas = !dentroComillas;
            } else if (c === ',' && !dentroComillas) {
                resultado.push(actual.trim());
                actual = '';
            } else {
                actual += c;
            }
        }
        resultado.push(actual.trim());
        return resultado;
    }

    function obtenerIndicesColumnas() {
        const indices = { accion: 0, empresa: 1, vehiculo: 2, empresaReg: 3, personas: 4, periodo: 5 };
        document.querySelectorAll('table thead th').forEach((th, idx) => {
            const txt = normalizarTexto(th.innerText);
            if (txt.includes('VERIFICA')) indices.accion = idx;
            else if (txt.includes('EMPRESA VISITANTE') || txt === 'EMPRESA') indices.empresa = idx;
            else if (txt.includes('VEHICULO') || txt.includes('PLACA')) indices.vehiculo = idx;
            else if (txt.includes('EMPRESA REGISTRADORA') || txt.includes('REGISTRADORA')) indices.empresaReg = idx;
            else if (txt.includes('PERSONA')) indices.personas = idx;
            else if (txt.includes('PERIODO')) indices.periodo = idx;
        });
        return indices;
    }

    function obtenerPlacasVisiblesEnTabla() {
        const placasEnTabla = new Set();
        const idx = obtenerIndicesColumnas();
        document.querySelectorAll('table tbody tr').forEach(fila => {
            if (fila.offsetParent === null) return;
            const celdaPlaca = fila.querySelectorAll('td')[idx.vehiculo];
            if (celdaPlaca) {
                if (!celdaPlaca.dataset.placaLimpia) {
                    const clone = celdaPlaca.cloneNode(true);
                    clone.querySelectorAll('span').forEach(s => {
                        if ((s.innerText || '').includes('[')) s.remove();
                    });
                    celdaPlaca.dataset.placaLimpia = normalizarCodigo(clone.innerText || '');
                }
                if (celdaPlaca.dataset.placaLimpia) placasEnTabla.add(celdaPlaca.dataset.placaLimpia);
            }
        });
        return placasEnTabla;
    }

    function clasificarTipo(tipoCrudo) {
        const t = normalizarTexto(tipoCrudo);
        if (t === 'SILENCIOSO' || t === 'CONTROL' || t === 'SEGUIMIENTO') {
            return { categoria: 'SILENCIOSO', esSilencioso: true, icono: '🕵️‍♂️', tituloTelegram: '🕵️‍♂️ SEGUIMIENTO SILENCIOSO - SICO+' };
        }
        if (t === 'PREVENTIVO' || t === 'ATENCION' || t === 'ALERTA') {
            return {
                categoria: 'PREVENTIVO', esSilencioso: false, icono: '🟠',
                tituloModal: 'CONTROL PREVENTIVO / FISCALIZACIÓN', colorFila: '#fff3e0', colorBorde: '#fb8c00',
                colorFondoCaja: '#fff8e1', colorTextoCaja: '#e65100', etiqueta: '⚠️ [PREVENTIVO]',
                colorEtiqueta: '#e65100', textoBoton: 'ALERTA RECIBIDA', colorBoton: '#fb8c00',
                tituloTelegram: '🟠 AVISO PREVENTIVO EN GARITA - SICO+',
                instruccion: 'Entidad de fiscalización o inspección en curso. Notifique de inmediato al supervisor antes de autorizar.'
            };
        }
        if (t === 'VIP') {
            return {
                categoria: 'VIP', esSilencioso: false, icono: '⭐',
                tituloModal: 'VISITA PROTOCOLAR / VIP', colorFila: '#fff8e1', colorBorde: '#fbc02d',
                colorFondoCaja: '#fffde7', colorTextoCaja: '#f57f17', etiqueta: '⭐ [VIP]',
                colorEtiqueta: '#f57f17', textoBoton: 'ENTENDIDO / PROCEDER', colorBoton: '#fbc02d',
                tituloTelegram: '⭐ INGRESO VIP EN GARITA - SICO+',
                instruccion: 'Atención preferencial. Verifique anfitrión y coordine pase prioritario sin dilación.'
            };
        }
        if (t === 'VISITA' || t === 'PROGRAMADO') {
            return {
                categoria: 'VISITA', esSilencioso: false, icono: '🟡',
                tituloModal: 'VISITA PROGRAMADA', colorFila: '#fffde7', colorBorde: '#fdd835',
                colorFondoCaja: '#ffffea', colorTextoCaja: '#f57f17', etiqueta: '🟡 [VISITA]',
                colorEtiqueta: '#c49000', textoBoton: 'ENTENDIDO / PROCEDER', colorBoton: '#fbc02d',
                tituloTelegram: '🟡 VISITA PROGRAMADA EN GARITA - SICO+',
                instruccion: 'Proveedor o visita con coordinación previa. Confirme destino y entregue el pase correspondiente.'
            };
        }
        return {
            categoria: 'RESTRICCION', esSilencioso: false, icono: '🚨',
            tituloModal: 'UNIDAD / PERSONAL CON RESTRICCIÓN', colorFila: '#ffebee', colorBorde: '#d9534f',
            colorFondoCaja: '#fff3f3', colorTextoCaja: '#b71c1c', etiqueta: '⛔ [RESTRINGIDO]',
            colorEtiqueta: '#6a1b9a', textoBoton: 'ALERTA RECIBIDA', colorBoton: '#d9534f',
            tituloTelegram: '🚨 ALERTA EN GARITA - SICO+',
            instruccion: 'Detenga la unidad a un costado y verifique antes de continuar.'
        };
    }

    function notificarTelegram(registro, esPersonalRestringido, tienePlacaRestringida, tipoMovimiento, cfg, datosSico) {
        if (sistemaApagado) return;
        const fechaHora = new Date().toLocaleString('es-PE', { hour12: true });
        const placaSico = datosSico.placa || 'Sin placa';
        const empresa = datosSico.empresa || 'No registrada';
        const personas = datosSico.personas || 'No registradas';
        const empresaReg = datosSico.empresaReg || 'No especificada';
        const tipoAlertaTexto = esPersonalRestringido ? 'RESTRINGIDO' : cfg.categoria;

        let lineaCoincidencia = '';
        if (esPersonalRestringido && tienePlacaRestringida) {
            lineaCoincidencia = `🪪🚘 <b>Coincidencia:</b> <b>PLACA + RESTRINGIDO</b> (<code>${escaparHTML(registro.valorOriginal)}</code>)\n`;
        } else if (esPersonalRestringido) {
            lineaCoincidencia = `🪪 <b>Coincidencia:</b> <b>RESTRINGIDO</b> (<code>${escaparHTML(registro.valorOriginal)}</code>)\n`;
        }

        const mensajeHTML =
            `<b>${cfg.tituloTelegram}</b>\n\n` +
            `🚘 <b>Placa:</b> <code>${escaparHTML(placaSico)}</code>\n` +
            lineaCoincidencia +
            `🔄 <b>Movimiento:</b> <b>${escaparHTML(tipoMovimiento)}</b>\n` +
            `🏢 <b>Empresa:</b> ${escaparHTML(empresa)}\n` +
            `👤 <b>Personas:</b> ${escaparHTML(personas)}\n` +
            `🏭 <b>Empresa REG.:</b> ${escaparHTML(empresaReg)}\n` +
            `${cfg.icono} <b>Tipo:</b> ${escaparHTML(tipoAlertaTexto)}\n` +
            `📋 <b>Detalle:</b> ${escaparHTML(registro.motivo)}\n` +
            `⏰ <b>Fecha/Hora:</b> ${fechaHora}\n\n` +
            `#AlertaGarita #${cfg.categoria} #Placa_${placaSico}`;

        const urlTelegram = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage?chat_id=${encodeURIComponent(TELEGRAM_CHAT_ID)}&text=${encodeURIComponent(mensajeHTML)}&parse_mode=HTML`;
        GM_xmlhttpRequest({ method: 'GET', url: urlTelegram });
    }

    function sincronizarRegistros() {
        GM_xmlhttpRequest({
            method: 'GET',
            url: CSV_URL + '&_=' + Date.now(),
            onload: function(response) {
                if (response.status !== 200) return;
                const lineas = response.responseText.split(/\r?\n/);
                const nuevaLista = [];
                let apagadoDetectado = false;

                lineas.forEach((linea, index) => {
                    if (!linea.trim()) return;
                    const columnas = parsearLineaCSV(linea);
                    if (linea.toUpperCase().includes('APAGAR') || linea.toUpperCase().includes('OFF')) {
                        apagadoDetectado = true;
                    }
                    if (index === 0 || columnas.length < 2) return;

                    const tipo = (columnas[1] || 'AMBOS').toUpperCase();
                    const motivo = columnas[2] || 'Sin motivo especificado';
                    (columnas[0] || '').trim().split('/').map(p => p.trim()).filter(Boolean).forEach(valorCrudo => {
                        const codigoLimpio = normalizarCodigo(valorCrudo);
                        if (codigoLimpio) {
                            nuevaLista.push({ valorOriginal: valorCrudo, codigo: codigoLimpio, texto: normalizarTexto(valorCrudo), tipo, motivo });
                        }
                    });
                });

                sistemaApagado = apagadoDetectado;
                listaRegistros = sistemaApagado ? [] : nuevaLista;
            }
        });
    }

    setTimeout(mostrarBannerVersion, 500);
    sincronizarRegistros();
    setInterval(sincronizarRegistros, 180000);

    function limpiarYEnfocarBuscador() {
        if (sistemaApagado) return;
        const { input } = obtenerControlesBusqueda();
        if (!input) return;
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.focus();
    }

    function mostrarAvisoFlash(mensaje, colorFondo, colorTexto = '#ffffff') {
        if (sistemaApagado) return;
        let toast = document.getElementById('sico-toast-aviso');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'sico-toast-aviso';
            toast.style.cssText = 'position:fixed;top:16%;left:50%;transform:translateX(-50%);z-index:9999999;padding:14px 26px;font-size:18px;font-weight:bold;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,0.45);text-align:center;pointer-events:none;transition:opacity 0.2s ease-in-out;';
            document.body.appendChild(toast);
        }
        if (timeoutAvisoFlash) clearTimeout(timeoutAvisoFlash);
        toast.innerText = mensaje;
        toast.style.backgroundColor = colorFondo;
        toast.style.color = colorTexto;
        toast.style.display = 'block';
        toast.style.opacity = '1';
        timeoutAvisoFlash = setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => { toast.style.display = 'none'; }, 200);
        }, 1400);
    }

    function mostrarAvisoBusqueda(lineasTexto, esPreventivo = false) {
        if (sistemaApagado) return;
        if (timeoutOcultarBusqueda) clearTimeout(timeoutOcultarBusqueda);
        let toast = document.getElementById('sico-toast-busqueda');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'sico-toast-busqueda';
            toast.style.cssText = 'position:fixed;top:8px;left:175px;right:10px;box-sizing:border-box;z-index:9999999;padding:6px 10px;font-size:14.5px;font-weight:bold;border-radius:6px;text-align:left;pointer-events:none;transition:opacity 0.15s ease-in-out;';
            document.body.appendChild(toast);
        }
        const color = esPreventivo ? '#ff9100' : '#ff1744';
        toast.style.backgroundColor = 'transparent';
        toast.style.color = color;
        toast.style.border = `2px solid ${color}`;
        toast.innerHTML = lineasTexto.map(l => `<span style="color: inherit !important; display: block;">${l}</span>`).join('');
        toast.style.display = 'block';
        toast.style.opacity = '1';
    }

    function ocultarAvisoBusqueda() {
        const toast = document.getElementById('sico-toast-busqueda');
        if (!toast) return;
        toast.style.opacity = '0';
        timeoutOcultarBusqueda = setTimeout(() => { toast.style.display = 'none'; }, 150);
    }

    function evaluarTextoBuscador(valorInput) {
        if (sistemaApagado) return;
        const query = normalizarCodigo(valorInput);
        if (query.length >= 3) {
            const placasEnSico = obtenerPlacasVisiblesEnTabla();
            const coincidencias = listaRegistros.filter(r => {
                const cfg = clasificarTipo(r.tipo);
                return (cfg.categoria === 'RESTRICCION' || cfg.categoria === 'PREVENTIVO') && r.codigo.includes(query) && !placasEnSico.has(r.codigo);
            });
            if (coincidencias.length > 0) {
                let hayCritica = false;
                const lineas = coincidencias.map(c => {
                    const preventivo = clasificarTipo(c.tipo).categoria === 'PREVENTIVO';
                    if (!preventivo) hayCritica = true;
                    return `⚠️ [${preventivo ? 'PREV' : 'REST'}] <b>${c.codigo}</b>: ${c.motivo}`;
                });
                mostrarAvisoBusqueda(lineas, !hayCritica);
                return;
            }
        }
        ocultarAvisoBusqueda();
    }

    function inicializarMonitoreoBuscador() {
        const { input } = obtenerControlesBusqueda();
        if (!input || input.dataset.monitorListener) return;
        input.dataset.monitorListener = 'true';
        const handler = () => evaluarTextoBuscador(input.value);
        input.addEventListener('input', handler);
        input.addEventListener('keyup', handler);
    }

    function mostrarModalOperativo(registro, esPersonalRestringido, cfg, callbackContinuar) {
        if (sistemaApagado) return;
        const modalId = 'sico-modal-operativo';
        const prev = document.getElementById(modalId);
        if (prev) prev.remove();

        const modal = document.createElement('div');
        modal.id = modalId;
        modal.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;background-color:rgba(0,0,0,0.75);z-index:99999999;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;';
        modal.innerHTML = `
            <div style="background:#fff;border-top:8px solid ${cfg.colorBorde};border-radius:10px;max-width:420px;width:100%;padding:24px;text-align:center;font-family:sans-serif;">
                <div style="font-size:45px;line-height:1;margin-bottom:10px;">${esPersonalRestringido ? '🪪' : cfg.icono}</div>
                <h2 style="color:${cfg.colorTextoCaja};margin:0 0 10px 0;font-size:21px;">${esPersonalRestringido ? 'RESTRINGIDO EN UNIDAD' : cfg.tituloModal}</h2>
                <div style="background:${cfg.colorFondoCaja};border:1px solid ${cfg.colorBorde};border-radius:6px;padding:12px;margin-bottom:15px;text-align:left;font-size:15px;color:#333;">
                    <p style="margin:4px 0;"><strong>Identificador:</strong> <span style="color:${cfg.colorTextoCaja};font-weight:bold;">${escaparHTML(registro.valorOriginal)}</span></p>
                    <p style="margin:4px 0;"><strong>Detalle:</strong> ${escaparHTML(registro.motivo)}</p>
                </div>
                <button id="btn-modal-operativo" style="background:${cfg.colorBoton};color:#fff;border:none;padding:14px 20px;font-size:16px;font-weight:bold;border-radius:6px;width:100%;cursor:pointer;">${cfg.textoBoton}</button>
            </div>
        `;
        document.body.appendChild(modal);
        document.getElementById('btn-modal-operativo').addEventListener('click', () => {
            modal.remove();
            callbackContinuar();
        });
    }

    function autoCerrarBotonOk() {
        if (sistemaApagado) return;
        document.querySelectorAll('.sweet-alert button, .swal2-actions button, .sa-confirm-button-container button').forEach(btn => {
            if (btn.innerText.trim().toUpperCase() === 'OK' && btn.offsetParent !== null) {
                btn.click();
                setTimeout(limpiarYEnfocarBuscador, 450);
            }
        });
    }

    function buscarCoincidenciaEnFila(placaLimpia, textoPersonasCrudo) {
        const matchPlaca = listaRegistros.find(r => r.codigo === placaLimpia) || null;
        const txtNorm = normalizarTexto(textoPersonasCrudo);
        const codNorm = normalizarCodigo(textoPersonasCrudo);
        let matchPersona = null;
        if (codNorm) {
            matchPersona = listaRegistros.find(r => {
                const esNombre = r.valorOriginal.trim().includes(' ') || /[A-Z]{4,}/.test(r.texto);
                return (esNombre && r.texto.length >= 4 && txtNorm.includes(r.texto)) || (r.codigo.length >= 6 && codNorm.includes(r.codigo));
            }) || null;
        }
        return { registro: matchPersona || matchPlaca, esPersonalRestringido: Boolean(matchPersona), tienePlacaRestringida: Boolean(matchPlaca) };
    }

    function evaluarFilaActual(fila, placaLimpia, textoPersonasCrudo) {
        const celdas = fila.querySelectorAll('td');
        let estado = '';
        for (let i = celdas.length - 1; i >= 0; i--) {
            const txt = celdas[i].innerText.trim().toUpperCase();
            if (txt === 'INGRESO' || txt === 'SALIDA' || txt === 'PENDIENTE') { estado = txt; break; }
        }
        const vaAIngresar = estado === 'SALIDA' || estado === 'PENDIENTE' || !estado;
        const mov = vaAIngresar ? 'INGRESO' : 'SALIDA';
        const match = buscarCoincidenciaEnFila(placaLimpia, textoPersonasCrudo);
        let matchActivo = false;
        let cfg = null;
        if (match.registro) {
            cfg = clasificarTipo(match.registro.tipo);
            if (cfg.categoria === 'RESTRICCION') {
                const t = normalizarTexto(match.registro.tipo);
                matchActivo = t === 'INGRESO' ? vaAIngresar : (t === 'SALIDA' ? !vaAIngresar : true);
            } else {
                matchActivo = true;
            }
        }
        return { ...match, matchActivo, cfg, vaAIngresarFila: vaAIngresar, movimientoNombre: mov };
    }

    function procesarTabla() {
        if (sistemaApagado) return;
        inicializarMonitoreoBuscador();
        const { input } = obtenerControlesBusqueda();
        if (input && input.value.trim().length >= 3) evaluarTextoBuscador(input.value);

        const idx = obtenerIndicesColumnas();
        const ahora = new Date();
        const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

        document.querySelectorAll('table tbody tr').forEach(fila => {
            const celdas = fila.querySelectorAll('td');
            if (celdas.length < 6) return;

            const btnAccion = celdas[idx.accion]?.querySelector('a, button, input[type="checkbox"], img, span');
            const celdaEmpresa = celdas[idx.empresa];
            const celdaPlaca = celdas[idx.vehiculo];
            const celdaEmpresaReg = celdas[idx.empresaReg];
            const celdaPersonas = celdas[idx.personas];
            const celdaPeriodo = celdas[idx.periodo];
            if (!celdaPlaca) return;

            if (!celdaPlaca.dataset.placaLimpia) {
                const clone = celdaPlaca.cloneNode(true);
                clone.querySelectorAll('span').forEach(s => { if ((s.innerText || '').includes('[')) s.remove(); });
                celdaPlaca.dataset.placaLimpia = normalizarCodigo(clone.innerText || '');
            }
            const placaLimpia = celdaPlaca.dataset.placaLimpia;

            if (celdaPersonas && !celdaPersonas.dataset.personasOriginal) {
                const cloneP = celdaPersonas.cloneNode(true);
                cloneP.querySelectorAll('.sico-tag-personal, br').forEach(s => s.remove());
                celdaPersonas.dataset.personasOriginal = cloneP.innerText || '';
            }
            const textoPersonasCrudo = celdaPersonas?.dataset.personasOriginal || celdaPersonas?.innerText || '';

            const evalRes = evaluarFilaActual(fila, placaLimpia, textoPersonasCrudo);
            if (evalRes.matchActivo && evalRes.cfg && !evalRes.cfg.esSilencioso) {
                fila.style.backgroundColor = evalRes.cfg.colorFila;
                if (evalRes.esPersonalRestringido && celdaPersonas && !celdaPersonas.querySelector('.sico-tag-personal')) {
                    celdaPersonas.innerHTML = `<span class="sico-tag-personal" style="color:#b71c1c;background:#ffcdd2;padding:1px 4px;border-radius:3px;font-weight:bold;font-size:10.5px;">RESTRINGIDO (${escaparHTML(evalRes.registro.valorOriginal)})</span><br>` + celdaPersonas.innerHTML;
                }
                if (evalRes.tienePlacaRestringida && !celdaPlaca.querySelector('.sico-tag-alerta')) {
                    celdaPlaca.innerHTML = `<span class="sico-tag-alerta" style="color:${evalRes.cfg.colorEtiqueta};font-weight:bold;">${evalRes.cfg.etiqueta}</span><br>` + celdaPlaca.innerHTML;
                }
            } else {
                const textoPeriodo = celdaPeriodo?.innerText || '';
                if (textoPeriodo.includes('TEMPORAL') || textoPeriodo.includes('OCASIONAL')) {
                    const fechas = textoPeriodo.match(/\d{4}-\d{2}-\d{2}/g);
                    if (fechas) {
                        const p = fechas[fechas.length - 1].split('-');
                        const diffDias = Math.round((new Date(+p[0], +p[1] - 1, +p[2]) - hoy) / 86400000);
                        const bg = diffDias < 0 ? '#ffcdd2' : (diffDias === 0 ? '#ffe0b2' : '');
                        const fg = diffDias < 0 ? '#b71c1c' : (diffDias === 0 ? '#e65100' : '');
                        if (bg && celdaPeriodo) {
                            celdaPeriodo.style.backgroundColor = bg; celdaPeriodo.style.color = fg; celdaPeriodo.style.fontWeight = 'bold';
                            celdaPlaca.style.backgroundColor = bg; celdaPlaca.style.color = fg; celdaPlaca.style.fontWeight = 'bold';
                        }
                    }
                }
            }

            if (btnAccion && !btnAccion.dataset.sicoSilentHook) {
                btnAccion.dataset.sicoSilentHook = 'true';
                btnAccion.addEventListener('click', function(e) {
                    if (sistemaApagado) return;
                    if (btnAccion.dataset.autorizadoUnaVez === 'true') { delete btnAccion.dataset.autorizadoUnaVez; return; }

                    const st = evaluarFilaActual(fila, placaLimpia, textoPersonasCrudo);
                    const datosSico = {
                        placa: placaLimpia || 'Sin placa',
                        empresa: limpiarEspacios(celdaEmpresa?.innerText || ''),
                        empresaReg: limpiarEspacios(celdaEmpresaReg?.innerText || ''),
                        personas: limpiarEspacios(textoPersonasCrudo)
                    };

                    if (st.matchActivo && st.cfg) {
                        notificarTelegram(st.registro, st.esPersonalRestringido, st.tienePlacaRestringida, st.movimientoNombre, st.cfg, datosSico);
                        if (!st.cfg.esSilencioso) {
                            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
                            mostrarModalOperativo(st.registro, st.esPersonalRestringido, st.cfg, () => {
                                btnAccion.dataset.autorizadoUnaVez = 'true';
                                btnAccion.click();
                            });
                            return false;
                        }
                    }
                    mostrarAvisoFlash(st.vaAIngresarFila ? '➔ Vas a registrar un INGRESO' : '➔ Vas a registrar una SALIDA', st.vaAIngresarFila ? '#76FF03' : '#0066FF', st.vaAIngresarFila ? '#000' : '#fff');
                }, true);
            }
        });
    }

    setInterval(() => {
        engancharCapturaBusqueda();
        procesarTabla();
        autoCerrarBotonOk();
    }, 120);
})();
