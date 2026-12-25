# Rechnung-Ablage: ein einzelnes Skript, keine Pakete. Nur COPY, kein RUN –
# so baut GitHub das Image für Intel/AMD und ARM ohne Emulation.
FROM node:24-alpine
LABEL org.opencontainers.image.source="https://github.com/FloG93/Privat-Projekte"
LABEL org.opencontainers.image.description="Ablage für die verschlüsselten Sicherungen der App „Rechnung“"
WORKDIR /app
COPY server.mjs .
ENV NODE_ENV=production DATEN=/data PORT=8787
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=60s --timeout=5s --start-period=5s CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server.mjs"]
