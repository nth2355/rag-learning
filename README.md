# mnemora — RAG Learning Workspace

Ứng dụng hỗ trợ học từ tài liệu PDF bằng AI: hỏi đáp có nguồn, tóm tắt nội dung, tạo quiz và flashcard.

Bạn có thể tải tài liệu lên, đặt câu hỏi và mở lại trang PDF được tham chiếu để kiểm tra câu trả lời. Nội dung tài liệu cũng có thể được chuyển thành bản tóm tắt, câu hỏi trắc nghiệm hoặc thẻ ghi nhớ để ôn tập.

Ứng dụng chạy trực tiếp trên Windows bằng Python và Node.js. Cấu hình local sử dụng SQLite và Qdrant nhúng, không cần Docker, PostgreSQL hay Qdrant server.

> Backend và dữ liệu được lưu trên máy của bạn. Với cấu hình mặc định, ứng dụng dùng Gemini API để sinh nội dung và gửi phần ngữ cảnh cần thiết từ tài liệu đến dịch vụ này.

## Tính năng

Phase 2 bổ sung kho PDF chung, nhiều góc học tập, chọn nhiều tài liệu, nhiều hội thoại lưu trên server, lịch sử quiz theo từng lượt làm, xem lại summary/flashcard và giao diện monochrome. Một PDF có thể dùng trong nhiều góc mà không tạo lại embedding.

Phase 3 bổ sung bộ nhớ hội thoại theo từng phiên, truy xuất ngữ nghĩa có phạm vi, viết lại truy vấn có điều kiện, nén ngữ cảnh và ngân sách token động cho lượt chat. Memory không thay thế bằng chứng PDF và không tạo citation.

- **Quản lý tài liệu:** tải lên, xem, tải xuống và xóa PDF theo tài khoản.
- **Hỏi đáp có nguồn:** trả lời dựa trên tài liệu, kèm tên file và số trang để đối chiếu.
- **Tóm tắt:** tùy chọn độ dài, trọng tâm và yêu cầu bổ sung.
- **Quiz:** tạo câu hỏi trắc nghiệm theo tài liệu hoặc chủ đề, chọn độ khó, xem điểm và giải thích đáp án.
- **Flashcard:** tạo thẻ hỏi–đáp và ghi nhận khi hoàn thành phiên ôn tập.
- **Thống kê học tập:** theo dõi lượt hỏi đáp, quiz đã hoàn thành, flashcard đã ôn và hoạt động gần đây.
- **Xuất kết quả:** hỗ trợ Markdown, JSON và CSV cho flashcard.

## Công nghệ sử dụng

| Thành phần | Công nghệ |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI |
| Database | SQLAlchemy, SQLite (migration Phase 2) |
| Vector database | Qdrant local |
| Embedding | `GreenNode/GreenNode-Embedding-Large-VN-Mixed-V1` |
| Reranker | `BAAI/bge-reranker-large` |
| LLM mặc định | Gemini 2.5 Flash |
| Xác thực | JWT |

### Cách hoạt động

Khi PDF được tải lên, backend trích xuất văn bản, chia thành các đoạn và lưu embedding vào Qdrant. Mỗi đoạn đi kèm thông tin tài liệu, số trang và mã đoạn để phục vụ truy xuất nguồn.

Khi người dùng đặt câu hỏi, hệ thống:

1. Tìm các đoạn liên quan bằng độ tương đồng cosine.
2. Dùng reranker để sắp xếp lại kết quả.
3. Chọn ngữ cảnh phù hợp và gửi cho LLM.
4. Trả về câu trả lời cùng các nguồn tham chiếu.

Mặc định, luồng hỏi đáp lấy 15 đoạn để rerank và giữ lại tối đa 5 đoạn trước khi áp dụng giới hạn ngữ cảnh. Các truy vấn qua API được giới hạn trong tài liệu thuộc tài khoản đang đăng nhập.

## Chạy trên Windows

### 1. Chuẩn bị

Cài đặt:

- **Python 3.11**, bao gồm Python Launcher (`py`).
- **Node.js 22** và npm.
- API key để sử dụng Gemini.

Cần Internet để cài dependency, tải mô hình và gọi Gemini API. GPU không bắt buộc: embedding và reranker dùng CUDA nếu PyTorch nhận diện được, nếu không sẽ chạy trên CPU.

Clone repository hoặc tải ZIP từ GitHub rồi giải nén:

```powershell
git clone https://github.com/nth2355/RAG-QuizzApp.git
cd RAG-QuizzApp
```

### 2. Cài dependency

Mở terminal tại thư mục gốc và chạy:

```powershell
.\setup.cmd
```

Script sẽ tìm môi trường Python 3.11 hoặc 3.12 còn hoạt động trong các thư mục sau, theo thứ tự:

1. `RAG_Backend/venv`
2. `RAG_Backend/.venv`
3. `RAG_Backend/.venv-local`

Nếu chưa có môi trường phù hợp, script tạo `RAG_Backend/.venv-local` bằng Python 3.11, sau đó cài dependency backend và frontend.

Setup cũng tạo các file cấu hình nếu chúng chưa tồn tại:

- `RAG_Backend/.env`: sao chép từ mẫu và sinh JWT secret ngẫu nhiên.
- `RAG_Backend/.env.local`: cấu hình SQLite và thư mục vector local.

Các file cấu hình và môi trường đã có được giữ nguyên. Nếu `.venv-local` tồn tại nhưng bị hỏng, hãy đổi tên thư mục đó trước khi chạy lại setup.

### 3. Cấu hình API key

Mở `RAG_Backend/.env`, thay giá trị mẫu bằng API key của bạn:

```dotenv
RAG_GOOGLE_API_KEY=your-google-api-key
```

Giữ JWT secret do setup sinh. Không commit hoặc chia sẻ file chứa API key và secret.

### 4. Khởi động

Tại thư mục gốc, mở hai cửa sổ terminal riêng.

Chạy backend:

```powershell
.\start-backend.cmd
```

Chạy frontend:

```powershell
.\start-frontend.cmd
```

Sau đó truy cập:

| Địa chỉ | Mục đích |
| --- | --- |
| http://127.0.0.1:5173 | Giao diện ứng dụng |
| http://127.0.0.1:8000/docs | Tài liệu API |
| http://127.0.0.1:8000/health | Kiểm tra backend |

Dừng từng tiến trình bằng **Ctrl+C**.

Các file CMD gọi PowerShell với `ExecutionPolicy Bypass` chỉ trong tiến trình được mở, không thay đổi chính sách hệ thống. Bạn không cần kích hoạt môi trường bằng `Activate.ps1`.

### 5. Bắt đầu sử dụng

1. Đăng ký tài khoản và đăng nhập.
2. Tải PDF lên trong mục tài liệu, chờ lập chỉ mục hoàn tất.
3. Tạo góc học tập, thêm tài liệu từ kho chung, rồi chọn tài liệu để hỏi đáp, tóm tắt, tạo quiz hoặc flashcard.
4. Bấm vào nguồn tham chiếu để kiểm tra nội dung trong PDF.
5. Theo dõi hoạt động học tập tại dashboard.

Lần đầu sử dụng chức năng cần mô hình, ứng dụng có thể mất thêm thời gian để tải embedding và reranker. Khi chạy backend bằng launcher, cache mô hình nằm trong thư mục `hf_cache` ở gốc dự án.

## Cấu hình

Backend đọc `.env` rồi `.env.local` trong thư mục `RAG_Backend`. Nếu trùng cấu hình, `.env.local` được ưu tiên. Biến môi trường của tiến trình được ưu tiên hơn cả hai file.

| Biến | Ý nghĩa |
| --- | --- |
| `RAG_GOOGLE_API_KEY` | API key cho Gemini |
| `JWT_SECRET_KEY` | Secret dùng cho JWT |
| `RAG_DATABASE_URL` | URL kết nối database |
| `RAG_STORAGE_DIR` | Thư mục lưu vector Qdrant |
| `RAG_MAX_UPLOAD_BYTES` | Giới hạn upload, mặc định `26214400` byte (25 MiB) |
| `RAG_PRELOAD_MODELS` | Nạp embedding và reranker khi khởi động nếu đặt `true`; mặc định `false` |
| `RAG_CONTEXT_ENABLED` | Bật pipeline ngữ cảnh Phase 3 |
| `RAG_CONTEXT_WINDOW_TOKENS` | Hard context window do cấu hình mô tả |
| `RAG_CONTEXT_SOFT_TOKENS` | Soft prompt budget |
| `RAG_CONTEXT_OUTPUT_TOKENS` | Token dự trữ cho output |
| `RAG_CONTEXT_DEBUG` | Trả metrics usage cho ứng dụng debug/developer |
| `RAG_MEMORY_COLLECTION` | Collection Qdrant riêng cho semantic conversation memory |

Xem thêm tại [config.py](RAG_Backend/src/config.py) và [.env.example](RAG_Backend/.env.example).

Frontend mặc định gọi API tại `http://localhost:8000`. Để thay đổi, tạo `RAG_Frontend/.env`:

```dotenv
VITE_API_URL=http://127.0.0.1:8000
```

Khởi động lại frontend sau khi đổi cấu hình. CORS mặc định cho phép `localhost` và `127.0.0.1` tại cổng 5173.

## Lưu trữ dữ liệu

Với cấu hình do setup mới tạo:

| Đường dẫn | Nội dung |
| --- | --- |
| `RAG_Backend/data` | PDF đã tải lên |
| `RAG_Backend/storage/rag.db` | Tài khoản, metadata tài liệu và hoạt động học tập |
| `RAG_Backend/storage/qdrant-local` | Vector của tài liệu |
| `hf_cache` | Cache mô hình khi dùng launcher |

Dừng backend trước khi sao lưu PDF, SQLite và vector cùng nhau.

Chỉ chạy **một tiến trình backend cho mỗi thư mục Qdrant local**. Không dùng nhiều worker hoặc chạy CLI đồng thời trên cùng thư mục.

Nếu chưa dùng setup hoặc chưa đặt `RAG_STORAGE_DIR`, đường dẫn vector mặc định trong code là `RAG_Backend/storage/qdrant`.

### Chuyển từ PostgreSQL sang SQLite

SQLite là database riêng. Tài khoản, metadata và lịch sử trong PostgreSQL không tự chuyển sang; PDF và vector cũ cũng không tự xuất hiện trong tài khoản SQLite.

Bạn cần tải lại PDF qua ứng dụng hoặc thực hiện migration riêng. Setup không xóa dữ liệu cũ. Thư mục `qdrant-local` được dùng riêng để tránh trộn vector có document ID từ hai database.

### Giới hạn migration Phase 2

Migration tự động của Phase 2 chỉ hỗ trợ SQLite. Cấu hình PostgreSQL cũ cần migration riêng; không chuyển database bằng cách đổi URL trong Phase 2.

## Kiểm tra

### Frontend

Từ thư mục gốc:

```powershell
cd RAG_Frontend
npm.cmd test
npm.cmd run build
```

### Backend

Dùng Python của môi trường mà launcher đang chọn. Ví dụ, nếu setup tạo `.venv-local`:

```powershell
cd RAG_Backend
.\.venv-local\Scripts\python.exe -m unittest discover -s tests -v
```

Nếu đang dùng `venv` hoặc `.venv`, thay `.venv-local` trong lệnh cho đúng.

Test backend sử dụng database, PDF và Qdrant trong thư mục tạm; embedding và phản hồi AI được giả lập. Test không gọi dịch vụ AI và không thay đổi dữ liệu thật.

## Giới hạn hiện tại

- Chỉ hỗ trợ PDF có văn bản trích xuất được. PDF scan cần OCR trước khi tải lên.
- Chat dùng ngữ cảnh gần nhất, recall ngữ nghĩa theo hội thoại và compression có ngưỡng. Memory không phải bằng chứng PDF và không dùng để tạo citation.
- Nguồn tham chiếu mở đến trang PDF, chưa highlight chính xác đoạn văn.
- Quiz phục vụ tự học và trả đáp án về trình duyệt. Backend tính lại điểm, nhưng ứng dụng chưa phải hệ thống thi chống gian lận.
- Với tài liệu dài vượt giới hạn ngữ cảnh, quiz và flashcard lấy mẫu các đoạn, nên một bộ câu hỏi hoặc thẻ có thể chưa bao phủ toàn bộ tài liệu.

Nội dung do AI tạo có thể sai hoặc thiếu. Hãy đối chiếu với tài liệu gốc qua các nguồn đính kèm khi cần.

## Nâng cấp và sử dụng Phase 2

- Dừng backend cũ trước khi chạy bản mới. Lần khởi động đầu tạo bản sao SQLite `.pre-phase2-*.bak` rồi áp dụng migration có phiên bản; không reset dữ liệu. Lịch sử cũ nằm ở **Lịch sử học tập → Chỉ hiển thị lịch sử chưa gán góc học tập**.
- Vào **Góc học tập**, tạo góc, mở tab **Tài liệu** để upload hoặc thêm nhiều PDF từ kho chung. Các tab Chat/Tóm tắt/Quiz/Flashcard chỉ dùng tài liệu trong góc.
- **Gỡ khỏi góc** giữ PDF và vector. **Xóa khỏi kho** xóa PDF, vector và mọi liên kết; nội dung lịch sử và thông tin nguồn được giữ lại, nguồn đã xóa không mở được.
- Xóa góc sẽ xóa hội thoại và lịch sử thuộc góc đó, nhưng giữ kho PDF chung. Giao diện có xác nhận trước khi xóa.
- Hội thoại có URL riêng và khôi phục từ server sau reload. Chat có ngữ cảnh hội thoại gần nhất giới hạn; chưa triển khai bộ nhớ dài hạn.
- Trên workspace hiện tại, các venv cũ bị mất Python gốc. Launcher có thể dùng runtime Python 3.11 chính thức đã khôi phục tại `RAG_Backend/storage/python-test-runtime`, cùng dependency hiện có. Thư mục này được Git bỏ qua; máy mới vẫn cần cài Python và chạy `setup.cmd`.

Chi tiết kiến trúc, API, migration và kiểm thử: [docs/phase_2](docs/phase_2/ARCHITECTURE.md).
