import java.sql.*;
import java.time.LocalDate;

/** Seeds a minimal campsite product for the isolated HTTP closure only. */
public final class SeedCampsiteHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password = args.length >= 5 ? args[4] : "";
        LocalDate checkIn = LocalDate.now().plusDays(60);
        try (Connection c = DriverManager.getConnection(url, args[3], password)) {
            long productId;
            try (PreparedStatement p = c.prepareStatement(
                    "INSERT INTO service_product(product_code,product_type,name,city,description,base_price,status,operator_id) VALUES(?,?,?,?,?,?,?,1)", Statement.RETURN_GENERATED_KEYS)) {
                p.setString(1, "HTTP-CAMP-" + System.currentTimeMillis()); p.setString(2, "campsite");
                p.setString(3, "HTTP隔离营地"); p.setString(4, "TestCity"); p.setString(5, "HTTP隔离营地产品");
                p.setBigDecimal(6, new java.math.BigDecimal("300.00")); p.setString(7, "active"); p.executeUpdate();
                try (ResultSet keys = p.getGeneratedKeys()) { keys.next(); productId = keys.getLong(1); }
            }
            try (PreparedStatement p = c.prepareStatement("INSERT INTO campsite_product_detail(product_id,address,latitude,longitude,site_count,max_guests,amenities,checkin_rule,operator_id) VALUES(?,?,?,?,?,?,?,?,1)")) {
                p.setLong(1, productId); p.setString(2, "TestCity隔离营地"); p.setBigDecimal(3, new java.math.BigDecimal("30.0000000")); p.setBigDecimal(4, new java.math.BigDecimal("120.0000000"));
                p.setInt(5, 10); p.setInt(6, 20); p.setString(7, "停车位"); p.setString(8, "14:00入住"); p.executeUpdate();
            }
            try (PreparedStatement p = c.prepareStatement("INSERT INTO service_product_price(product_id,version_no,start_date,end_date,price,status,operator_id) VALUES(?,?,?,?,?,'active',1)")) {
                p.setLong(1, productId); p.setInt(2, 1); p.setDate(3, Date.valueOf(checkIn.minusDays(1))); p.setDate(4, Date.valueOf(checkIn.plusDays(30))); p.setBigDecimal(5, new java.math.BigDecimal("300.00")); p.executeUpdate();
            }
            try (PreparedStatement p = c.prepareStatement("INSERT INTO service_product_availability(product_id,available_date,capacity,reserved,status,operator_id) VALUES(?,?,10,0,'open',1)")) {
                p.setLong(1, productId); p.setDate(2, Date.valueOf(checkIn)); p.executeUpdate();
            }
            System.out.println("CAMPSITE_HTTP_FIXTURE_PASS productId=" + productId + " checkIn=" + checkIn + " checkOut=" + checkIn.plusDays(2) + " amount=600.00");
        }
    }
}
