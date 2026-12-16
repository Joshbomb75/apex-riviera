// Apex Riviera Windows DirectInput wheel bridge. Use pipes, not a console.
// Launch with the decimal top-level game HWND. Send one ASCII command per line.
// F 0 arms a connected wheel. F -1000..1000 renews a finite force. STOP disarms.
// Nothing persistent is written to the wheel or to the user's driver settings.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0601
#endif
#define DIRECTINPUT_VERSION 0x0800
#include <windows.h>
#include <objbase.h>
#include <dinput.h>
#include <algorithm>
#include <array>
#include <cerrno>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#ifdef _MSC_VER
#pragma comment(lib, "dinput8.lib")
#pragma comment(lib, "dxguid.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "ole32.lib")
#endif

namespace {
constexpr int limit = DI_FFNOMINALMAX / 10;
constexpr DWORD durationUs = 80000; // Device-side cutoff survives a stalled helper.
constexpr ULONGLONG timeoutMs = 100;
constexpr char disconnected[] =
    "{\"connected\":false,\"name\":\"\",\"axes\":[],\"buttons\":[],\"ffb\":false,\"active\":false}\n";

bool expired(ULONGLONG now, ULONGLONG last) { return now-last >= timeoutMs; }
LONG magnitude(int command) {
    return static_cast<LONG>(std::clamp(command, -1000, 1000) * limit / 1000);
}

// No buffered commands survive a tick. Never wrap, truncate or partially
// interpret an invalid line. STOP dominates a batch, even if force follows.
struct Commands {
    bool stop = false, quit = false, force = false, arm = false;
    int value = 0;
    bool mayDrive(bool active) const {
        return !quit && !stop && force && (active || arm);
    }
};
struct Input {
    char line[32]{};
    unsigned used = 0;
    bool invalid = false;

    void finish(Commands& out) {
        if (used && line[used-1] == '\r') --used;
        line[used] = 0;
        if (invalid) { out.stop = true; return; }
        if (std::strcmp(line, "QUIT") == 0) { out.quit = true; return; }
        if (std::strcmp(line, "STOP") == 0) { out.stop = true; return; }
        if (used < 3 || line[0] != 'F' || line[1] != ' ') { out.stop = true; return; }
        unsigned i = 2;
        const bool negative = line[i] == '-';
        if (negative || line[i] == '+') ++i;
        if (i == used || used-i > 4) { out.stop = true; return; }
        int n = 0;
        for (; i < used; ++i) {
            if (line[i] < '0' || line[i] > '9') { out.stop = true; return; }
            n = n*10 + (line[i]-'0');
        }
        if (n > 1000) { out.stop = true; return; }
        out.arm |= n == 0;
        out.force = true;
        out.value = negative ? -n : n;
    }
    void add(Commands& out, const char* data, size_t count) {
        for (size_t i = 0; i < count; ++i) {
            const char c = data[i];
            if (c == '\n') {
                finish(out);
                used = 0;
                invalid = false;
            } else if (!c || used >= sizeof(line)-1) {
                invalid = out.stop = true;
            } else line[used++] = c;
        }
    }
    bool poll(Commands& out) {
        HANDLE pipe = GetStdHandle(STD_INPUT_HANDLE);
        DWORD available = 0, count = 0;
        if (!PeekNamedPipe(pipe, nullptr, 0, nullptr, &available, nullptr)) return false;
        if (!available) return true;
        char data[512];
        if (!ReadFile(pipe, data, std::min<DWORD>(available, sizeof(data)), &count, nullptr)
            || !count) return false;
        add(out, data, count);
        if (available > 128) out.stop = true; // A backlog cannot be a live force stream.
        return true;
    }
};

// Keep only the most recent sample. A parent that stops reading stdout must
// never prevent the control loop from releasing the wheel or observing EOF.
struct Output {
    SRWLOCK lock = SRWLOCK_INIT;
    HANDLE event = nullptr, thread = nullptr;
    HANDLE pipe = GetStdHandle(STD_OUTPUT_HANDLE);
    char frame[4096]{};
    DWORD length = 0;
    bool done = false;
    volatile LONG failed = 0;
    static DWORD WINAPI writeLoop(void* context) {
        auto& out = *static_cast<Output*>(context);
        for (;;) {
            if (WaitForSingleObject(out.event, INFINITE) != WAIT_OBJECT_0) break;
            char data[sizeof(out.frame)];
            AcquireSRWLockShared(&out.lock);
            const bool done = out.done;
            DWORD count = out.length;
            std::memcpy(data, out.frame, count);
            ReleaseSRWLockShared(&out.lock);
            if (done) return 0;
            DWORD written = 0;
            if (!WriteFile(out.pipe, data, count, &written, nullptr) || written != count) break;
        }
        InterlockedExchange(&out.failed, 1);
        return 1;
    }
    bool start() {
        event = CreateEventW(nullptr, FALSE, FALSE, nullptr);
        if (event) thread = CreateThread(nullptr, 0, writeLoop, this, 0, nullptr);
        return thread != nullptr;
    }
    bool healthy() { return !InterlockedCompareExchange(&failed, 0, 0); }
    bool send(const std::string& s) {
        if (s.size() > sizeof(frame)) return false;
        AcquireSRWLockExclusive(&lock);
        length = static_cast<DWORD>(s.size());
        std::memcpy(frame, s.data(), length);
        ReleaseSRWLockExclusive(&lock);
        return SetEvent(event) != FALSE;
    }
    bool close() {
        if (thread) {
            AcquireSRWLockExclusive(&lock);
            done = true;
            ReleaseSRWLockExclusive(&lock);
            SetEvent(event);
            // The writer may have copied the frame but not entered WriteFile
            // yet. Retry cancellation during the bounded join. On failure the
            // process exits with its static Output and handles still intact.
            DWORD result = WAIT_TIMEOUT;
            for (int n = 0; result == WAIT_TIMEOUT && n < 10; ++n) {
                CancelSynchronousIo(thread);
                result = WaitForSingleObject(thread, 20);
            }
            if (result != WAIT_OBJECT_0) return false;
            CloseHandle(thread);
            thread = nullptr;
        }
        if (event) CloseHandle(event);
        event = nullptr;
        return true;
    }
};

std::string escapeName(const WCHAR* name) {
    WCHAR safe[MAX_PATH]{};
    for (size_t i = 0; i < MAX_PATH-1 && name[i]; ++i) {
        const auto c = name[i];
        safe[i] = (c < 32 || (c >= 0x7f && c <= 0x9f) ||
                   (c >= 0x2028 && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)) ? L'?' : c;
    }
    char text[MAX_PATH*4]{};
    const int n = WideCharToMultiByte(CP_UTF8, 0, safe, -1, text, sizeof(text), nullptr, nullptr);
    std::string result;
    for (int i = 0; i < n-1; ++i) {
        const unsigned char c = static_cast<unsigned char>(text[i]);
        if (c == '\\' || c == '"') result += '\\';
        result += text[i];
    }
    return result;
}

bool steeringDevice(const DIDEVICEINSTANCEW& item) {
    // Driving class or HID Simulation Controls / Automobile Simulation Device.
    // Do not infer a wheel merely from the presence of axes or vibration.
    return (GET_DIDEVICE_TYPE(item.dwDevType) == DI8DEVTYPE_DRIVING &&
            GET_DIDEVICE_SUBTYPE(item.dwDevType) != DI8DEVTYPEDRIVING_HANDHELD) ||
           (item.wUsagePage == 0x02 && item.wUsage == 0x02);
}
using Devices = std::vector<DIDEVICEINSTANCEW>;
BOOL CALLBACK enumerate(const DIDEVICEINSTANCEW* item, void* context) {
    if (steeringDevice(*item)) static_cast<Devices*>(context)->push_back(*item);
    return DIENUM_CONTINUE;
}

constexpr std::array<DWORD,8> offsets = {
    DIJOFS_X, DIJOFS_Y, DIJOFS_Z, DIJOFS_RX, DIJOFS_RY, DIJOFS_RZ,
    DIJOFS_SLIDER(0), DIJOFS_SLIDER(1)
};
struct Axis {
    bool present = false;
    LONG low = 0, high = 65535;
    double normalize(LONG raw) const {
        if (!present || high <= low) return 0.0;
        const double span = static_cast<double>(high) - low;
        return std::clamp(2.0 * (static_cast<double>(raw)-low) / span - 1.0, -1.0, 1.0);
    }
};

class Wheel {
    IDirectInput8W* di;
    IDirectInputDevice8W* device = nullptr;
    IDirectInputEffect* effect = nullptr;
    HWND game, owner = nullptr;
    DWORD gamePid = 0;
    unsigned connection = 0;
    GUID preferred{};
    std::string name;
    std::array<Axis,8> axes{};
    DIJOYSTATE2 state{};
    ULONGLONG last = 0;
    bool capable = false, refused = false;

    bool sample() {
        if (!focused() || FAILED(device->Poll())) return false;
        return focused() && SUCCEEDED(device->GetDeviceState(sizeof(state), &state));
    }
    bool acquire(bool exclusive) {
        const DWORD mode = exclusive ? DISCL_EXCLUSIVE : DISCL_NONEXCLUSIVE;
        // Prefer DirectInput's own foreground revocation. Some drivers reject
        // the game's HWND because Electron and the helper are separate processes.
        for (int fallback = 0; fallback <= 1; ++fallback) {
            if (!focused()) return false;
            if (fallback && !owner) {
                owner = CreateWindowExW(WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW, L"STATIC",
                    L"Apex Riviera wheel", WS_POPUP, 0,0,0,0, nullptr, nullptr,
                    GetModuleHandleW(nullptr), nullptr);
                if (!owner) return false;
            }
            const DWORD scope = fallback ? DISCL_BACKGROUND : DISCL_FOREGROUND;
            if (SUCCEEDED(device->SetCooperativeLevel(fallback ? owner : game, mode | scope))
                && focused() && SUCCEEDED(device->Acquire()) && sample()) return true;
            device->Unacquire();
        }
        return false;
    }
    void release() {
        if (effect) {
            effect->Stop();
            effect->Unload();
            effect->Release();
            effect = nullptr;
        }
        if (device) device->Unacquire();
        last = 0;
    }
    bool restoreInput() {
        release();
        return acquire(false);
    }
    bool setForce(int value, ULONGLONG stamp) {
        DWORD axis = DIJOFS_X;
        LONG direction = DI_FFNOMINALMAX;
        DICONSTANTFORCE force{};
        DIEFFECT spec{};
        spec.dwSize = sizeof(spec);
        spec.dwFlags = DIEFF_CARTESIAN | DIEFF_OBJECTOFFSETS;
        spec.dwDuration = durationUs;
        spec.dwGain = DI_FFNOMINALMAX;
        spec.dwTriggerButton = DIEB_NOTRIGGER;
        spec.cAxes = 1;
        spec.rgdwAxes = &axis;
        spec.rglDirection = &direction;
        spec.cbTypeSpecificParams = sizeof(force);
        spec.lpvTypeSpecificParams = &force;
        if (!effect) {
            device->Unacquire();
            // Create the effect at zero, only after explicit arming. No
            // autocenter, global force gain or other driver property changes.
            if (!acquire(true) || !focused() ||
                device->CreateEffect(GUID_ConstantForce, &spec, &effect, nullptr) != DI_OK ||
                !effect) return false;
        }
        force.lMagnitude = magnitude(value);
        if (!focused() || expired(GetTickCount64(), stamp)) return false;
        const DWORD flags = DIEP_DURATION | DIEP_TYPESPECIFICPARAMS | DIEP_START;
        // Reject even a successful-but-truncated effect from a driver.
        const HRESULT hr = effect->SetParameters(&spec, flags);
        if ((hr != DI_OK && hr != DI_EFFECTRESTARTED) || !focused()) return false;
        last = stamp;
        return true;
    }
    void properties() {
        bool steeringActuator = false;
        for (size_t i = 0; i < axes.size(); ++i) {
            DIDEVICEOBJECTINSTANCEW info{};
            info.dwSize = sizeof(info);
            auto& axis = axes[i];
            axis = {};
            if (FAILED(device->GetObjectInfo(&info, offsets[i], DIPH_BYOFFSET))) continue;
            axis.present = true;
            if (i == 0) steeringActuator = (info.dwFlags & DIDOI_FFACTUATOR) != 0 ||
                                          (info.dwType & DIDFT_FFACTUATOR) != 0;
            DIPROPRANGE range{};
            range.diph = {sizeof(range), sizeof(range.diph), offsets[i], DIPH_BYOFFSET};
            if (SUCCEEDED(device->GetProperty(DIPROP_RANGE, &range.diph))
                && range.lMax > range.lMin && range.lMin != DIPROPRANGE_NOMIN
                && range.lMax != DIPROPRANGE_NOMAX) {
                axis.low = range.lMin;
                axis.high = range.lMax;
            }
        }
        DIDEVCAPS caps{};
        caps.dwSize = sizeof(caps);
        DIEFFECTINFOW info{};
        info.dwSize = sizeof(info);
        capable = steeringActuator && SUCCEEDED(device->GetCapabilities(&caps)) &&
                  (caps.dwFlags & DIDC_FORCEFEEDBACK) &&
                  SUCCEEDED(device->GetEffectInfo(&info, GUID_ConstantForce)) &&
                  ((info.dwStaticParams | info.dwDynamicParams) & DIEP_DURATION);
    }
public:
    Wheel(IDirectInput8W* input, HWND hwnd) : di(input), game(hwnd) {
        GetWindowThreadProcessId(game, &gamePid);
    }
    ~Wheel() {
        disconnect();
        if (owner) DestroyWindow(owner);
    }
    bool alive() const {
        DWORD pid = 0;
        return gamePid && GetWindowThreadProcessId(game, &pid) && pid == gamePid;
    }
    bool focused() const {
        return GetForegroundWindow() == game && !IsIconic(game) && IsWindowVisible(game) && alive();
    }
    bool connected() const { return device != nullptr; }
    void disconnect() {
        release();
        if (device) device->Release();
        device = nullptr;
        refused = false;
    }
    void discover() {
        Devices list;
        if (FAILED(di->EnumDevices(DI8DEVCLASS_GAMECTRL, enumerate, &list, DIEDFL_ATTACHEDONLY)))
            return;
        std::sort(list.begin(), list.end(), [this](const auto& a, const auto& b) {
            const auto& first = a.guidInstance;
            const auto& second = b.guidInstance;
            const bool pa = IsEqualGUID(preferred, first), pb = IsEqualGUID(preferred, second);
            if (pa != pb) return pa;
            return std::memcmp(&first, &second, sizeof(GUID)) < 0;
        });
        for (const auto& item : list) {
            if (!focused()) break;
            if (FAILED(di->CreateDevice(item.guidInstance, &device, nullptr))) continue;
            if (SUCCEEDED(device->SetDataFormat(&c_dfDIJoystick2)) && acquire(false)) {
                properties();
                if (axes[0].present && focused()) {
                    preferred = item.guidInstance;
                    name = escapeName(item.tszProductName);
                    ++connection;
                    return;
                }
            }
            disconnect();
        }
    }
    bool tick(const Commands& cmd, ULONGLONG now) {
        if (!focused()) return false;
        if (cmd.stop || (effect && expired(now,last))) {
            refused = false;
            if (effect && !restoreInput()) return false;
        }
        if (!sample()) return false;
        // Reconnect, watchdog and focus loss always require a fresh F 0.
        if (capable && !refused && cmd.mayDrive(effect != nullptr)) {
            if (!setForce(cmd.value, now)) {
                refused = true; // Don't repeatedly grab the device after a driver rejection.
                if (!restoreInput()) return false;
            }
        }
        return focused();
    }
    std::string frame() const {
        std::string out;
        out.reserve(1100);
        // Output keeps only the latest frame, so the parent may never see
        // the disconnected sample between two identical devices.
        out += "{\"connected\":true,\"connection\":";
        out += std::to_string(connection);
        out += ",\"name\":\"";
        out += name;
        out += "\",\"axes\":[";
        const LONG raw[] = {state.lX, state.lY, state.lZ, state.lRx, state.lRy, state.lRz,
                            state.rglSlider[0], state.rglSlider[1]};
        for (size_t i = 0; i < axes.size(); ++i) {
            char value[32];
            std::snprintf(value, sizeof(value), "%.6f", axes[i].normalize(raw[i]));
            if (i) out += ',';
            out += value;
        }
        out += "],\"buttons\":[";
        for (size_t i = 0; i < sizeof(state.rgbButtons); ++i) {
            if (i) out += ',';
            out += (state.rgbButtons[i] & 0x80) ? "true" : "false";
        }
        out += "],\"ffb\":";
        out += capable ? "true" : "false";
        out += ",\"active\":";
        out += effect ? "true}\n" : "false}\n";
        return out;
    }
};

class Pacer {
    // Windows 10 1803+ offers precise per-timer waits. No global timer setting.
    HANDLE timer = CreateWaitableTimerExW(nullptr, nullptr, 0x2,
                                          TIMER_MODIFY_STATE | SYNCHRONIZE);
    LARGE_INTEGER frequency{}, next{};
public:
    Pacer() {
        QueryPerformanceFrequency(&frequency);
        QueryPerformanceCounter(&next);
    }
    ~Pacer() { if (timer) CloseHandle(timer); }
    void wait() {
        LARGE_INTEGER now{};
        QueryPerformanceCounter(&now);
        next.QuadPart += frequency.QuadPart/100;
        const LONGLONG ticks = next.QuadPart-now.QuadPart;
        if (ticks <= 0) { next = now; return; }
        LARGE_INTEGER due{};
        due.QuadPart = -std::max<LONGLONG>(1, ticks*10000000/frequency.QuadPart);
        if (timer && SetWaitableTimer(timer, &due, 0, nullptr, nullptr, FALSE))
            WaitForSingleObject(timer, 20);
        else Sleep(static_cast<DWORD>(1 + ticks*1000/frequency.QuadPart));
    }
};

int run(IDirectInput8W* di, HWND game) {
    Wheel wheel(di, game);
    static Output output;
    if (!output.start()) { output.close(); return 1; }
    Pacer pacer;
    Input input;
    ULONGLONG nextSearch = 0, nextReport = 0, previous = GetTickCount64();
    while (wheel.alive() && output.healthy()) {
        MSG msg{};
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&msg);
        const ULONGLONG now = GetTickCount64();
        Commands commands;
        if (!input.poll(commands) || commands.quit) break;
        if (expired(now, previous)) commands.stop = true;
        previous = now;
        if (wheel.connected()) {
            if (!wheel.tick(commands, now)) {
                wheel.disconnect();
                nextSearch = now + 250;
            }
        } else {
            // Do not let a partial line begin before connection and arm later.
            if (input.used) input.invalid = true;
            if (now >= nextSearch && wheel.focused()) {
                wheel.discover();
                nextSearch = now + 750;
            }
        }
        if (wheel.connected()) {
            if (!output.send(wheel.frame())) break;
            nextReport = 0;
        } else {
            if (input.used) input.invalid = true;
            if (now >= nextReport) {
                if (!output.send(disconnected)) break;
                nextReport = now + 334;
            }
        }
        pacer.wait();
    }
    wheel.disconnect();
    return output.close() ? 0 : 1;
}

bool testStalledOutput() {
    // Nobody consumes the pipe. The second complete frame cannot fit.
    static Output writers[8];
    for (auto& out : writers) {
        HANDLE reader = nullptr;
        if (!CreatePipe(&reader, &out.pipe, nullptr, sizeof(out.frame))) return false;
        const std::string full(sizeof(out.frame), 'x');
        bool ok = out.start() && out.send(full);
        DWORD available = 0;
        const ULONGLONG deadline = GetTickCount64() + 1000;
        while (ok && !available && GetTickCount64() < deadline) {
            Sleep(1);
            ok = PeekNamedPipe(reader, nullptr, 0, nullptr, &available, nullptr) != FALSE;
        }
        ok = ok && available && out.send(full);
        Sleep(10);
        if (!out.close()) return false;
        CloseHandle(out.pipe);
        CloseHandle(reader);
        if (!ok || out.event || out.thread) return false;
    }
    return true;
}

bool selfTest() {
    // No enumeration, acquisition or torque, even if real wheels are attached.
    auto parse = [](const std::string& s) {
        Input input;
        Commands c;
        input.add(c, s.data(), s.size());
        return c;
    };
    for (auto s : {"F -1001\n", "F 1001\n", "F -\n", "F 1.0\n", "F \n", "F +99999\n",
                   "F 00000000000000000000000000000000000000000000000000\n",
                   "STOP\r\n", "F 1000\nSTOP\nF 12\n"}) {
        if (!parse(s).stop) return false;
    }
    if (!parse(std::string("F 0\0\n",5)).stop || !parse("QUIT\n").quit) return false;
    Input input;
    Commands c;
    input.add(c, "F 0\r", 4);
    if (c.force) return false;
    input.add(c, "\nF -1000\n", 9);
    if (c.stop || !c.force || !c.arm || c.value != -1000) return false;
    const Commands only = parse("F +1000\n");
    if (only.stop || only.arm || !only.force || only.value != 1000) return false;
    if (only.mayDrive(false) || !only.mayDrive(true) || !c.mayDrive(false) ||
        parse("F 0\nF 532\nSTOP\n").mayDrive(true) ||
        parse("F 0\nQUIT\n").mayDrive(true)) return false;
    if (magnitude(1000) != 1000 || magnitude(-1000) != -1000 || magnitude(0) != 0 ||
        magnitude(2000000) > 1000 || magnitude(-2000000) < -1000) return false;
    if (expired(1001, 1000) || !expired(1100,1000) || !expired(1150,1000) ||
        durationUs > 150000 || timeoutMs > 150) return false;
    const Axis channel{true,-100,100};
    if (channel.normalize(-120) != -1 || channel.normalize(0) != 0 ||
        channel.normalize(240) != 1 || Axis{}.normalize(7) != 0) return false;
    if (escapeName(L"A\n\x7f\u202e\"\\") != "A???\\\"\\\\") return false;
    DIDEVICEINSTANCEW fake{};
    for (auto kind : {DI8DEVTYPE_GAMEPAD, DI8DEVTYPE_JOYSTICK, DI8DEVTYPE_MOUSE}) {
        fake.dwDevType = kind;
        if (steeringDevice(fake)) return false;
    }
    fake.dwDevType = DI8DEVTYPE_DRIVING;
    return steeringDevice(fake) && testStalledOutput();
}

HMODULE loadDirectInput() {
    WCHAR directory[MAX_PATH]{}, actual[MAX_PATH]{};
    const UINT length = GetSystemDirectoryW(directory, MAX_PATH);
    if (!length || length >= MAX_PATH) return nullptr;
    const std::wstring expected = std::wstring(directory) + L"\\dinput8.dll";
    HMODULE library = LoadLibraryExW(expected.c_str(), nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!library) return nullptr;
    const DWORD count = GetModuleFileNameW(library, actual, MAX_PATH);
    if (!count || count >= MAX_PATH || _wcsicmp(actual, expected.c_str()) != 0) {
        FreeLibrary(library);
        return nullptr;
    }
    return library;
}
} // namespace

int main(int argc, char** argv) {
    if (argc != 2) return 2;
    const bool test = std::strcmp(argv[1], "--self-test") == 0;
    HWND game = nullptr;
    if (!test) {
        if (!argv[1][0] || std::strspn(argv[1], "0123456789") != std::strlen(argv[1])) return 2;
        errno = 0;
        const auto n = std::strtoull(argv[1], nullptr, 10);
        if (errno || !n || n > UINTPTR_MAX) return 2;
        game = reinterpret_cast<HWND>(static_cast<uintptr_t>(n));
        if (!IsWindow(game) || GetAncestor(game, GA_ROOT) != game) return 2;
    }
    const HRESULT com = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    if (FAILED(com)) return 1;
    IDirectInput8W* di = nullptr;
    HMODULE library = loadDirectInput();
    const FARPROC entry = library ? GetProcAddress(library, "DirectInput8Create") : nullptr;
    decltype(&DirectInput8Create) create = nullptr;
    static_assert(sizeof(create) == sizeof(entry));
    std::memcpy(&create, &entry, sizeof(create));
    const HRESULT init = create ? create(GetModuleHandleW(nullptr), DIRECTINPUT_VERSION,
        IID_IDirectInput8W, reinterpret_cast<void**>(&di), nullptr) : E_FAIL;
    int code = 1;
    if (SUCCEEDED(init) && di) {
        if (test) {
            if (selfTest()) { std::puts("{\"selfTest\":true}"); code = 0; }
        } else code = run(di, game);
        di->Release();
    }
    if (library) FreeLibrary(library);
    CoUninitialize();
    return code;
}
