# Bank-Dienst: holt Kontostand und Umsätze über FinTS (Sparkasse) und führt Überweisungen aus.
# Spricht nur mit Directus im internen Docker-Netz – von außen nicht erreichbar.
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY bank.py einrichten.py ./
RUN useradd --create-home --uid 10001 bank && mkdir -p /data && chown bank /data
USER bank
CMD ["python", "bank.py"]
