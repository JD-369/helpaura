package app.hepaura.preview;

import java.net.InetAddress;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

public class WifiExchangeTest {
    static String encode(String sdp) {
        return java.util.Base64.getEncoder().encodeToString(sdp.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
    }
    public static void main(String[] args) throws Exception {
        InetAddress ip = InetAddress.getLocalHost();
        if (!ip.isSiteLocalAddress()) {
            ip = java.net.NetworkInterface.networkInterfaces().flatMap(n -> n.inetAddresses())
                .filter(a -> a instanceof java.net.Inet4Address && a.isSiteLocalAddress()).findFirst().orElseThrow();
        }
        LinkedBlockingQueue<String> events = new LinkedBlockingQueue<>();
        WifiExchange.Listener listener = (event, data) -> events.offer(event + ":" + data);
        try (WifiExchange host = new WifiExchange(ip, listener); WifiExchange worker = new WifiExchange(ip, listener)) {
            String offer = "a=candidate:1 1 udp 123 foo.local 45678 typ host\r\n";
            String answer = "a=candidate:2 1 udp 456 foo.local 45679 typ host\r\n";
            host.start(true, encode(offer));
            String code = events.poll(5, TimeUnit.SECONDS);
            if (code == null || !code.startsWith("invite:") || code.length() != 37) throw new AssertionError();
            worker.start(false, code.substring(7));
            if (!("offer:" + encode(offer.replace("foo.local", ip.getHostAddress()))).equals(events.poll(5, TimeUnit.SECONDS))) throw new AssertionError();
            worker.reply(encode(answer));
            if (!("answer:" + encode(answer.replace("foo.local", ip.getHostAddress()))).equals(events.poll(5, TimeUnit.SECONDS))) throw new AssertionError();
        }
        System.out.println("PASS Wi-Fi invite round trip over local TCP");
    }
}
