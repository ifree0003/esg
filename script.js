// ===== 데이터 구조 =====
let fridges = [];
let activeFridgeId = null;
let selectedItemId = null; // 목록에서 선택된 항목 (상세보기용)

// 카메라 관련
let videoStream = null;
let scanIntervalId = null;

// DOM
const fridgeSelect = document.getElementById("fridgeSelect");
const manageFridgeBtn = document.getElementById("manageFridgeBtn");
const itemListEl = document.getElementById("itemList");
const inventoryTitle = document.getElementById("inventoryTitle");
const todayText = document.getElementById("todayText");
const scanLogList = document.getElementById("scanLogList");

// 모달 - 냉장고
const modalBackdrop = document.getElementById("modalBackdrop");
const modalCloseBtn = document.getElementById("modalCloseBtn");
const modalCancelBtn = document.getElementById("modalCancelBtn");
const modalAddBtn = document.getElementById("modalAddBtn");
const fridgeNameInput = document.getElementById("fridgeNameInput");
const fridgeListInModal = document.getElementById("fridgeListInModal");

// 모달 - QR
const qrModalBackdrop = document.getElementById("qrModalBackdrop");
const qrModalCloseBtn = document.getElementById("qrModalCloseBtn");
const manualAddBtn = document.getElementById("manualAddBtn");
const videoEl = document.getElementById("video");
const canvasEl = document.getElementById("canvas");

// QR 플로팅 버튼
const fabQR = document.getElementById("fabQR");

// 스플래시
const splashEl = document.getElementById("splash");

// ===== 유틸 =====
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function calcDDay(expiryISO) {
  if (!expiryISO) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(expiryISO);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function getPillClass(dDay) {
  if (dDay === null || isNaN(dDay)) return "default";
  if (dDay < 0) return "danger";
  if (dDay <= 2) return "warn";
  return "default";
}

function getPillText(dDay) {
  if (dDay === null || isNaN(dDay)) return "유통기한 없음";
  if (dDay < 0) return `기한 지남 ${Math.abs(dDay)}일`;
  return `D-${dDay}`;
}

function addScanLog(text) {
  const li = document.createElement("li");
  li.textContent = text;
  scanLogList.prepend(li);
  while (scanLogList.childElementCount > 10) {
    scanLogList.removeChild(scanLogList.lastChild);
  }
}

// ===== QR 내용 파싱 =====
function parseQRPayload(text) {
  // 1) JSON
  try {
    const obj = JSON.parse(text);
    if (obj && (obj.name || obj.productName)) {
      return {
        name: obj.name || obj.productName,
        expiryISO: obj.expiryISO || obj.expiry || obj.bestBefore,
        recipeUrl: obj.recipeUrl || obj.recipe,
        recycleGuide: obj.recycleGuide || obj.recycle,
      };
    }
  } catch {}

  // 2) key=value;key=value
  if (text.includes("=")) {
    const pairs = text.split(/[;&\n]/);
    const data = {};
    pairs.forEach((pair) => {
      const [k, v] = pair.split("=").map((s) => s && s.trim());
      if (k && v) data[k] = decodeURIComponent(v);
    });
    if (data.name || data.product || data.title) {
      return {
        name: data.name || data.product || data.title,
        expiryISO: data.expiryISO || data.expiry || data.bestBefore,
        recipeUrl: data.recipeUrl,
        recycleGuide: data.recycleGuide || data.recycle,
      };
    }
  }

  // 3) URL
  if (/^https?:\/\//.test(text)) {
    return { name: "(이름 직접 입력)", recipeUrl: text };
  }

  // 4) 그냥 텍스트
  const trimmed = text.trim();
  if (trimmed) return { name: trimmed };

  return null;
}

// ===== 렌더링: 냉장고 선택 =====
function renderFridgeSelect() {
  fridgeSelect.innerHTML = "";
  fridges.forEach((f) => {
    const opt = document.createElement("option");
    opt.value = f.id;
    opt.textContent = f.name;
    fridgeSelect.appendChild(opt);
  });
  if (activeFridgeId) fridgeSelect.value = activeFridgeId;
}

// ===== 렌더링: 인벤토리 (목록 / 상세) =====
function renderInventory() {
  const activeFridge = fridges.find((f) => f.id === activeFridgeId);
  todayText.textContent = `오늘 날짜: ${todayISO()}`;

  if (!activeFridge) {
    inventoryTitle.textContent = "냉장고 재고 목록";
    itemListEl.innerHTML =
      '<p class="inventory-list-empty">냉장고가 없습니다. 상단에서 냉장고를 추가하세요.</p>';
    return;
  }

  const items = activeFridge.items;
  if (!items.length) {
    selectedItemId = null;
  }

  const selectedItem = items.find((i) => i.id === selectedItemId);

  if (!items.length) {
    inventoryTitle.textContent = `${activeFridge.name} 재고 목록`;
    itemListEl.innerHTML =
      '<p class="inventory-list-empty">아직 항목이 없습니다. QR 버튼 또는 수동 추가로 등록해보세요.</p>';
    return;
  }

  if (selectedItem) {
    // ===== 상세보기 모드 =====
    inventoryTitle.textContent = `${activeFridge.name} - 상세보기`;
    itemListEl.innerHTML = "";

    const dDay = selectedItem.expiryISO
      ? calcDDay(selectedItem.expiryISO)
      : null;
    const source = selectedItem.source || "qr"; // 기본값을 qr로

    const container = document.createElement("div");
    container.className = "detail-container";

    // 헤더 (뒤로가기 + 제목 + D-day)
    const headerRow = document.createElement("div");
    headerRow.className = "detail-header-row";

    const backBtn = document.createElement("button");
    backBtn.className = "btn secondary";
    backBtn.textContent = "← 뒤로가기";
    backBtn.addEventListener("click", () => {
      selectedItemId = null;
      renderInventory();
    });

    const titleSpan = document.createElement("div");
    titleSpan.className = "detail-title";
    titleSpan.textContent = selectedItem.name || "(이름 없음)";

    const pill = document.createElement("span");
    pill.className = "pill " + getPillClass(dDay);
    pill.textContent = getPillText(dDay);

    headerRow.appendChild(backBtn);
    headerRow.appendChild(titleSpan);
    headerRow.appendChild(pill);

    // 유통기한
    const expirySection = document.createElement("div");
    expirySection.className = "detail-section";
    const expiryLabel = document.createElement("div");
    expiryLabel.className = "detail-label";
    expiryLabel.textContent = "유통기한";

    if (source === "manual") {
      // 수동 추가 항목만 수정 가능
      const expiryRow = document.createElement("div");
      expiryRow.className = "detail-row-inline";

      const dateInput = document.createElement("input");
      dateInput.type = "date";
      dateInput.className = "detail-input";
      dateInput.value = selectedItem.expiryISO || "";
      dateInput.addEventListener("change", () => {
        selectedItem.expiryISO = dateInput.value || null;
        renderInventory();
      });

      expiryRow.appendChild(dateInput);
      expirySection.appendChild(expiryLabel);
      expirySection.appendChild(expiryRow);
    } else {
      const expiryVal = document.createElement("div");
      expiryVal.className = "detail-value";
      expiryVal.textContent =
        selectedItem.expiryISO || "유통기한 정보 없음 (QR 데이터 없음)";
      expirySection.appendChild(expiryLabel);
      expirySection.appendChild(expiryVal);
    }

    // 분리배출
    const recycleSection = document.createElement("div");
    recycleSection.className = "detail-section";
    const recycleLabel = document.createElement("div");
    recycleLabel.className = "detail-label";
    recycleLabel.textContent = "분리배출 방법";

    if (source === "manual") {
      const recycleInput = document.createElement("input");
      recycleInput.className = "detail-input";
      recycleInput.placeholder = "예: 플라라벨 분리, 뚜껑 분리 배출";
      recycleInput.value = selectedItem.recycleGuide || "";
      recycleInput.addEventListener("input", () => {
        selectedItem.recycleGuide = recycleInput.value;
      });
      recycleSection.appendChild(recycleLabel);
      recycleSection.appendChild(recycleInput);
    } else {
      const recycleVal = document.createElement("div");
      recycleVal.className = "detail-value";
      recycleVal.textContent =
        selectedItem.recycleGuide || "분리배출 정보 없음 (QR 데이터 없음)";
      recycleSection.appendChild(recycleLabel);
      recycleSection.appendChild(recycleVal);
    }

    // 레시피 (텍스트 + 이미지 미리보기)
    const recipeSection = document.createElement("div");
    recipeSection.className = "detail-section";
    const recipeLabel = document.createElement("div");
    recipeLabel.className = "detail-label";
    recipeLabel.textContent = "레시피 (URL 또는 이미지 링크)";

    if (source === "manual") {
      const recipeInput = document.createElement("input");
      recipeInput.className = "detail-input";
      recipeInput.placeholder =
        "예: https://이미지주소 또는 레시피 페이지 URL";
      recipeInput.value = selectedItem.recipeUrl || "";
      recipeInput.addEventListener("input", () => {
        selectedItem.recipeUrl = recipeInput.value;
        renderInventory();
      });
      recipeSection.appendChild(recipeLabel);
      recipeSection.appendChild(recipeInput);
    } else {
      const recipeVal = document.createElement("div");
      recipeVal.className = "detail-value";
      recipeVal.textContent =
        selectedItem.recipeUrl || "레시피 정보 없음 (QR 데이터 없음)";
      recipeSection.appendChild(recipeLabel);
      recipeSection.appendChild(recipeVal);
    }

    // ✅ 레시피 URL이 있을 때: 이미지 시도 → 실패 시 링크
    const url = selectedItem.recipeUrl;
    if (url && /^https?:\/\//.test(url)) {
      const previewWrapper = document.createElement("div");
      previewWrapper.style.marginTop = "6px";

      const img = document.createElement("img");
      img.src = url;
      img.alt = "레시피 이미지";
      img.className = "detail-image-preview";

      img.onload = () => {
        previewWrapper.appendChild(img);
      };

      img.onerror = () => {
        const linkDiv = document.createElement("div");
        linkDiv.className = "detail-value";
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "레시피 페이지 열기";
        linkDiv.appendChild(a);
        previewWrapper.appendChild(linkDiv);
      };

      recipeSection.appendChild(previewWrapper);
    }

    // 하단 버튼 (삭제)
    const actionRow = document.createElement("div");
    actionRow.className = "detail-section detail-row-inline";
    actionRow.style.justifyContent = "flex-end";

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn";
    deleteBtn.textContent = "삭제";
    deleteBtn.addEventListener("click", () => {
      if (!confirm("이 품목을 삭제할까요?")) return;
      activeFridge.items = activeFridge.items.filter(
        (i) => i.id !== selectedItem.id
      );
      selectedItemId = null;
      renderInventory();
    });

    actionRow.appendChild(deleteBtn);

    container.appendChild(headerRow);
    container.appendChild(expirySection);
    container.appendChild(recycleSection);
    container.appendChild(recipeSection);
    container.appendChild(actionRow);

    itemListEl.appendChild(container);
  } else {
    // ===== 목록 모드 =====
    inventoryTitle.textContent = `${activeFridge.name} 재고 목록`;
    itemListEl.innerHTML = "";

    items.forEach((item) => {
      const dDay = item.expiryISO ? calcDDay(item.expiryISO) : null;

      const row = document.createElement("div");
      row.className = "inventory-list-item";

      const nameSpan = document.createElement("div");
      nameSpan.className = "inventory-list-item-name";
      nameSpan.textContent = item.name || "(이름 없음)";

      const pill = document.createElement("span");
      pill.className = "pill " + getPillClass(dDay);
      pill.textContent = getPillText(dDay);

      row.appendChild(nameSpan);
      row.appendChild(pill);

      row.addEventListener("click", () => {
        selectedItemId = item.id;
        renderInventory();
      });

      itemListEl.appendChild(row);
    });
  }
}

// ===== 냉장고 관리 모달 =====
function renderFridgeListInModal() {
  fridgeListInModal.innerHTML = "";

  if (!fridges.length) {
    const li = document.createElement("li");
    li.textContent = "냉장고가 없습니다. 아래에서 새 냉장고를 추가하세요.";
    li.style.fontSize = "16px";
    fridgeListInModal.appendChild(li);
    return;
  }

  fridges.forEach((f) => {
    const li = document.createElement("li");

    const nameSpan = document.createElement("span");
    nameSpan.className = "fridge-item-name";
    nameSpan.textContent =
      f.name + (f.id === activeFridgeId ? " (선택됨)" : "");

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "fridge-item-actions";

    const selectBtn = document.createElement("button");
    selectBtn.className = "fridge-item-btn";
    selectBtn.textContent = "선택";
    selectBtn.addEventListener("click", () => {
      activeFridgeId = f.id;
      selectedItemId = null;
      renderFridgeSelect();
      renderInventory();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "fridge-item-btn delete";
    deleteBtn.textContent = "삭제";
    deleteBtn.addEventListener("click", () => {
      if (!confirm(`'${f.name}' 냉장고를 삭제할까요?`)) return;
      fridges = fridges.filter((ff) => ff.id !== f.id);
      if (activeFridgeId === f.id) {
        activeFridgeId = fridges[0] ? fridges[0].id : null;
        selectedItemId = null;
      }
      renderFridgeSelect();
      renderInventory();
      renderFridgeListInModal();
    });

    actionsDiv.appendChild(selectBtn);
    actionsDiv.appendChild(deleteBtn);

    li.appendChild(nameSpan);
    li.appendChild(actionsDiv);
    fridgeListInModal.appendChild(li);
  });
}

function openFridgeModal() {
  renderFridgeListInModal();
  fridgeNameInput.value = "";
  modalBackdrop.classList.remove("hidden");
  fridgeNameInput.focus();
}

function closeFridgeModal() {
  modalBackdrop.classList.add("hidden");
}

function addFridge(name) {
  const id = "fridge_" + Date.now();
  fridges.push({ id, name, items: [] });
  activeFridgeId = id;
  selectedItemId = null;
  renderFridgeSelect();
  renderInventory();
  renderFridgeListInModal();
}

// ===== 수동 항목 추가 (source = manual) =====
function manualAddItem() {
  const activeFridge = fridges.find((f) => f.id === activeFridgeId);
  if (!activeFridge) {
    alert("먼저 냉장고를 추가하세요.");
    return;
  }
  const name = prompt("제품 이름을 입력하세요:");
  if (!name) return;
  const expiryISO =
    prompt("유통기한(YYYY-MM-DD)를 입력하세요 (선택):") || null;
  const recipeUrl = prompt("레시피 URL (선택, 이미지 주소도 가능):") || null;
  const recycleGuide = prompt("분리배출 방법 (선택):") || null;

  const item = {
    id: "item_" + Date.now() + "_" + Math.random().toString(16).slice(2),
    name,
    expiryISO,
    recipeUrl,
    recycleGuide,
    source: "manual",
  };

  activeFridge.items.unshift(item);
  selectedItemId = item.id;
  renderInventory();
}

// ===== QR 스캐너 모달 + 카메라 =====
async function startCameraAndScan() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    alert("이 브라우저에서는 카메라를 사용할 수 없습니다.");
    return;
  }

  const activeFridge = fridges.find((f) => f.id === activeFridgeId);
  if (!activeFridge) {
    alert("먼저 냉장고를 추가하세요.");
    return;
  }

  try {
    videoStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    videoEl.srcObject = videoStream;

    const ctx = canvasEl.getContext("2d");
    const scan = () => {
      if (!videoEl.videoWidth || !videoEl.videoHeight) return;
      canvasEl.width = videoEl.videoWidth;
      canvasEl.height = videoEl.videoHeight;
      ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
      const imageData = ctx.getImageData(
        0,
        0,
        canvasEl.width,
        canvasEl.height
      );
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (code) {
        const text = code.data;
        addScanLog(text);
        const parsed = parseQRPayload(text);
        if (parsed) {
          const item = {
            id:
              "item_" +
              Date.now() +
              "_" +
              Math.random().toString(16).slice(2),
            name: parsed.name || "이름 미상",
            expiryISO: parsed.expiryISO || null,
            recipeUrl: parsed.recipeUrl || null,
            recycleGuide: parsed.recycleGuide || null,
            source: "qr",
          };
          activeFridge.items.unshift(item);
          selectedItemId = item.id;
          renderInventory();
        }
      }
    };

    scanIntervalId = setInterval(scan, 800);
    fabQR.classList.add("active");
    fabQR.textContent = "ON";
  } catch (err) {
    console.error(err);
    alert("카메라 권한을 허용했는지 확인해주세요.");
  }
}

function stopCameraAndScan() {
  if (scanIntervalId) {
    clearInterval(scanIntervalId);
    scanIntervalId = null;
  }
  if (videoStream) {
    videoStream.getTracks().forEach((track) => track.stop());
    videoStream = null;
  }
  videoEl.srcObject = null;
  fabQR.classList.remove("active");
  fabQR.textContent = "QR";
}

// QR 모달 열기/닫기
function openQRModal() {
  qrModalBackdrop.classList.remove("hidden");
  startCameraAndScan();
}

function closeQRModal() {
  stopCameraAndScan();
  qrModalBackdrop.classList.add("hidden");
}

// ===== 이벤트 바인딩 =====
manageFridgeBtn.addEventListener("click", openFridgeModal);

modalCloseBtn.addEventListener("click", closeFridgeModal);
modalCancelBtn.addEventListener("click", closeFridgeModal);

modalAddBtn.addEventListener("click", () => {
  const name = fridgeNameInput.value.trim();
  if (!name) {
    alert("냉장고 이름을 입력하세요.");
    return;
  }
  addFridge(name);
  fridgeNameInput.value = "";
});

fridgeSelect.addEventListener("change", (e) => {
  activeFridgeId = e.target.value;
  selectedItemId = null;
  renderInventory();
});

manualAddBtn.addEventListener("click", manualAddItem);

fabQR.addEventListener("click", () => {
  openQRModal();
});

qrModalCloseBtn.addEventListener("click", () => {
  closeQRModal();
});

// ===== 초기화 =====
window.addEventListener("DOMContentLoaded", () => {
  // 기본 냉장고 하나 생성
  const defaultId = "fridge_default";
  fridges.push({ id: defaultId, name: "내 냉장고", items: [] });
  activeFridgeId = defaultId;

  renderFridgeSelect();
  renderInventory();

  // (참고) 스플래시는 index.html 쪽 load 이벤트에서도 3초 후 숨기게 해놨을 거라,
  // 여기 거는 거랑 둘 다 있어도 문제는 없음.
});
