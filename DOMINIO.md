# Dominio propio para Kerf (GitHub Pages)

Ahora la página vive en `https://Print-Samuel.github.io/…`. Un dominio corto es un cambio de DNS y de ajustes, sin tocar el código. **No he añadido ningún archivo `CNAME` a propósito**: si se añade antes de que el dominio apunte a GitHub, la página deja de abrirse.

## 1. Elegir y comprar
- `kerf.com` casi seguro está ocupado o es "premium" (caro). Comprueba en el registrador antes de hacer planes.
- Alternativas cortas para probar: `kerf.app`, `kerf.bio`, `kerf.tools`, `kerf.science`, `usekerf.com`, `getkerf.com`. No he podido consultar su disponibilidad desde mi entorno.
- Cualquier registrador vale (Namecheap, Porkbun, Cloudflare Registrar…).

## 2. Orden correcto (importante)
1. GitHub: repositorio → Settings → Pages → *Custom domain* → escribe el dominio (p. ej. `kerf.app`) → Save. GitHub avisa de añadirlo antes de configurar el DNS.
2. En el DNS del registrador:
   - **Dominio raíz** (`kerf.app`): cuatro registros `A` hacia `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (opcional, IPv6: cuatro `AAAA` hacia `2606:50c0:8000::153`, `…8001::153`, `…8002::153`, `…8003::153`).
   - **`www`**: un `CNAME` de `www` hacia `Print-Samuel.github.io`.
   - Evita los registros comodín (`*.kerf.app`).
3. Espera: los cambios de DNS pueden tardar hasta 24 horas.
4. Comprueba con `dig kerf.app +noall +answer` (deben salir las cuatro IP).
5. Cuando GitHub muestre el dominio como correcto, marca *Enforce HTTPS*.

## 3. Después
- Si el repositorio publica desde una rama, el dominio se guarda en los ajustes; no hace falta archivo `CNAME`.
- Actualiza el enlace del README y el campo `SUPPORT.repo` si cambias el nombre del repositorio.
- El guardado de proyectos usa `localStorage`, que es **por dominio**: al cambiar de `github.io` al dominio nuevo, los proyectos ya guardados no se ven. Antes de cambiar, usa *Proyectos → Exportar todo* y luego *Importar* en el dominio nuevo.
