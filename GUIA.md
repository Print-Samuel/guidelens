# kerf: guía paso a paso (Windows, cmd)

## 1. Instalar

```
cd /d %USERPROFILE%\Desktop
git clone https://github.com/Print-Samuel/kerf.git
cd kerf
python -m venv .venv
.venv\Scripts\activate.bat
pip install -e ".[dev]"
python -m pytest -q
```

Si tu escritorio está en OneDrive, usa `cd /d %USERPROFILE%\OneDrive\Desktop`. Si Windows bloquea
`pytest.exe` o `kerf.exe` (Device Guard), usa siempre `python -m pytest` y `python -m kerf`.

## 2. Probar con el ejemplo

```
python -m kerf --genome data\example_genome.fa --region chr1:1000-1226 --out guides.html --tsv guides.tsv
```

Abre `guides.html`. En el ejemplo, la guía `GACCTGATCGGATACCTGAC` aparece con 2 off-targets plantados y
la guía `GTCAAGCTAGCTAGGATCCA` sale como "Avoid" porque existe una segunda copia exacta.

## 3. Usar un genoma real de *Arabidopsis*

1. Descarga el FASTA del genoma TAIR10 desde la página de *Arabidopsis thaliana* en Ensembl Plants
   (apartado de descargas de secuencia DNA) o desde TAIR. Déjalo en una carpeta `data_real` dentro del proyecto.
   No lo subas nunca a GitHub (el `.gitignore` ya excluye `*.fa` y `*.fa.gz`).
2. Mira cómo se llaman las secuencias: abre el principio del archivo (o usa `python -c "import gzip;print(gzip.open('data_real\\genoma.fa.gz','rt').readline())"`).
   En Ensembl son `1`, `2`, `3`, `4`, `5`; en TAIR, `Chr1`...`Chr5`.
3. Busca las coordenadas del gen (TAIR, Araport o Ensembl Plants) y ejecuta:

```
python -m kerf --genome data_real\genoma.fa.gz --region 5:INICIO-FIN --out gen.html --tsv gen.tsv
```

La búsqueda de off-targets lee el genoma entero una vez. Con un genoma de este tamaño debería tardar
unos minutos (estimación; en un genoma sintético de 25 Mb tarda 10 s con 3 mismatches).

## 4. Leer el informe

- **Recommended / Usable / Avoid**: el nivel, con el motivo al lado de cada guía.
- **Design**: 0-100, reglas transparentes (GC, TTTT, GGGG, G inicial, horquillas).
- **Specificity**: 100 = ningún off-target; baja si hay sitios parecidos en el genoma.
- Antes de pedir oligos, comprueba tus 2-3 mejores guías con CRISPOR o CHOPCHOP.

## 5. De la guía al laboratorio: oligos y condiciones de PCR

Oligos para pedir (vector pHEE401E; otros vectores con `--vector custom`, ver README):

```
python -m kerf oligos --from-tsv guias.tsv --top 3 --tsv hoja_pedido.tsv
```

Condiciones de PCR para un par de cebadores (Q5, Phusion u OneTaq):

```
python -m kerf pcr --fwd SECUENCIA --rev SECUENCIA --amplicon-bp 900 --polymerase q5 --template plasmid
```

Son un punto de partida basado en las guías de NEB, no un protocolo validado: comprueba la Tm con el calculador de NEB y,
si hay dudas, haz un gradiente de temperatura. No incluye el programa de Golden Gate ni el de hibridación de oligos (sin verificar).

## 6. Genotipar la edición con una digestión (PCR + enzima)

Cas9 corta a 3 pb del PAM y la reparación suele añadir o quitar unas pocas bases. Si un sitio de restricción cae justo en el corte,
el alelo editado lo pierde y se distingue en un gel del silvestre y del heterocigoto, sin secuenciar.

```
python -m kerf --genome TAIR10.fa --region Chr1:1000-3000 --tsv guias.tsv
python -m kerf --genome TAIR10.fa --region Chr1:1000-3000 --require-rflp --tsv guias.tsv
python -m kerf genotype --genome TAIR10.fa --from-tsv guias.tsv --top 3 --out genotipado.html --tsv cebadores.tsv
```

La columna `digest_enzymes` dice qué guías se pueden genotipar así. `genotype` abre una ficha por guía con cebadores, enzima, tamaños de banda
esperados, un gel simulado y el programa de PCR. Es un diseño de cribado: el gel es una simulación y las plantas que conserves
hay que confirmarlas por secuenciación.

## 7. Usar tu propio vector (exportado de Benchling)

```
python -m kerf vector --fasta mi_vector.fa
python -m kerf oligos --guide GACCTGATCGGATACCTGAC --vector-fasta mi_vector.fa
python -m kerf ispcr --fasta mi_vector.fa --fwd CEBADOR --rev CEBADOR
```

`vector` lee los sitios BsaI (o BsmBI/BbsI), los extremos de 4 nt que dejan y avisa si la enzima corta en más sitios del plásmido.
`ispcr` predice el tamaño de banda de un par de cebadores: útil para saber, antes de sembrar, qué banda da el clon correcto y qué banda da el vector vacío.

## 8. Versión web (sin terminal)

Abre `docs/index.html` en el navegador: pegas la secuencia, cargas el genoma si quieres, y obtienes las guías, los oligos, el ensayo de digestión con gel simulado y el programa de PCR.
Nada se sube a ningún sitio. Para publicarla: GitHub, Settings, Pages, rama `main`, carpeta `/docs`.

## Novedades de la web en la v0.4

La página tiene ahora siete pestañas: **Guías** (con mapa del locus), **Inserto y clonaje** (cebadores con colas Golden Gate, cantidades y programas de NEB,
clon simulado con las bandas de la PCR de colonias, digestión diagnóstica, knock-in y deleción entre dos guías), **Cebadores y stock** (importas tu lista en
CSV/TSV/FASTA, la empareja con tu secuencia, te dice qué falta y trae cebadores universales de secuenciación), **Laboratorio PCR** (anillamiento, extensión, ciclos según
las copias de molde, consejos de GC y perfil térmico) y **Mi ruta** (lista de pasos que se guarda en el navegador).

Cada recomendación indica su origen: protocolo de NEB, artículo, regla práctica o no verificado. No se da cifra para: longitud de brazos de donantes plasmídicos en
Arabidopsis, un "tamaño de inserto óptimo" universal, ni el programa de BbsI (adaptado de los de BsaI/BsmBI). Los ciclos según la cantidad de molde son una heurística.
La página no puede bajar genes por nombre: pega la secuencia genómica de TAIR, Ensembl Plants o NCBI.

## Búsqueda de genes por nombre (v0.4.1)

En la pestaña Guías escribe un locus de Arabidopsis (`AT1G01040`), un símbolo o un ID de Ensembl. La página consulta la API REST de Ensembl (`lookup/id` o `lookup/symbol`
con `expand=1` y luego `sequence/region`) y te da el modelo del gen y su secuencia genómica orientada como el gen. Después indica dónde cae cada corte (exón de la CDS y codón,
UTR o intrón), dibuja los exones en el mapa del locus y permite filtrar las guías a la secuencia codificante. Solo funciona donde el navegador puede llamar a `rest.ensembl.org`
(una dirección web normal como GitHub Pages, no una vista previa aislada). Se ha probado con respuestas simuladas de Ensembl construidas según el formato documentado,
aún no con el servicio real: comprueba el primer gen que cargues con la página de Ensembl.

## Exportar el clon simulado en GenBank (v0.4.2)

La pestaña Inserto y clonaje, y el detalle de una guía cuando el vector se lee de un FASTA, exportan el producto simulado de Golden Gate como GenBank anotado (inserto o gRNA,
las dos uniones y los cebadores de la PCR de colonias). Ábrelo en Benchling o SnapGene para compararlo con tu secuenciación. Las características del vector no se anotan porque un FASTA no las
trae: cópialas de tu propio mapa. Comprobado leyendo el archivo de vuelta (secuencia, coordenadas y hebra de los cebadores).


## Ejemplos sintéticos

Todos los ejemplos de Kerf son inventados (genoma de ejemplo, vector de 2 kb con hueco BsaI, cebadores `oDEMO_001`…`004`, carriles de gel). No proceden de ningún laboratorio ni plásmido real. Están en `data/` y `examples/`, y en la web hay un botón *Cargar un ejemplo* en las pestañas Guías, Cebadores, PCR y Gel.


## Sugerencias y errores

En la web: pestaña *Info* → *Sugerencias e informes de errores* (o el enlace del pie de página). Escribe a kerfcrispr@gmail.com: el botón *Enviar por correo* abre tu aplicación de correo con el mensaje preparado (o, como alternativa, una incidencia pública de GitHub) con la versión, el idioma, el navegador y la pestaña; nunca se añaden tus secuencias. También puedes abrir una incidencia directamente en el repositorio. Kerf es © 2026 Samuel Ubiedo Cerqueira: la página lleva una marca de agua discreta y los informes, los archivos GenBank y las imágenes de gel indican que están hechos con Kerf.
