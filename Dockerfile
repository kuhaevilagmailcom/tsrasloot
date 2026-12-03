FROM python:3.11-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PORT=3000 DB_PATH=/data/casino_bot.db
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY web/index.html web/arcade.js ./web/
COPY web/advance ./web/advance
RUN mkdir -p /data
VOLUME /data
EXPOSE 3000
CMD ["python", "main.py"]
