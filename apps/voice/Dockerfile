FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir piper-tts==1.9.2 fastapi==0.168.5 uvicorn==0.58.0
COPY model.py .
RUN python model.py
COPY main.py .
USER 65534:65534
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8010","--no-access-log","--limit-concurrency","16"]
